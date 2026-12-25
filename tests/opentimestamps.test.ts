import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { OpenTimestampsAdapter } from '../src/infrastructure/anchor/opentimestamps.adapter.js';

const ROOT = new Uint8Array(32).fill(1);
const HASH = 'a'.repeat(64);

const setup = (answer: (url: string) => Response | Error) => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const adapter = new OpenTimestampsAdapter(async (input, init) => {
        calls.push({ url: String(input), init });
        const result = answer(String(input));
        if (result instanceof Error) throw result;
        return result;
    });
    return { adapter, calls };
};

describe('OpenTimestamps', () => {
    it('sends only the hash and keeps the calendars that answer', async () => {
        const { adapter, calls } = setup((url) => {
            if (url.includes('b.pool')) return new Response('internal error', { status: 500 });
            if (url.includes('catallaxy')) return new Error('down');
            return new Response(new Uint8Array([1, 2]));
        });

        assert.deepEqual(await adapter.submit(ROOT), [new Uint8Array([1, 2]), new Uint8Array([1, 2])]);
        for (const { init } of calls) assert.deepEqual(init?.body, ROOT);
    });

    it('fails when no calendar answers', async () => {
        const { adapter } = setup(() => new Response('', { status: 503 }));
        await assert.rejects(adapter.submit(ROOT), /No OpenTimestamps calendar answered/);
    });

    it('waits while the calendar has nothing new', async () => {
        const { adapter, calls } = setup(() => new Response('Pending', { status: 404 }));
        const calendar = 'https://alice.btc.calendar.opentimestamps.org';
        assert.equal(await adapter.upgrade({ calendar, commitment: ROOT }), null);
        assert.equal(calls[0].url, `${calendar}/timestamp/${'01'.repeat(32)}`);
    });

    it('never calls a calendar it does not know', async () => {
        const { adapter, calls } = setup(() => new Response(new Uint8Array([1])));
        for (const calendar of ['http://127.0.0.1:8545', 'https://alice.btc.calendar.opentimestamps.org.evil.com']) {
            assert.equal(await adapter.upgrade({ calendar, commitment: ROOT }), null);
        }
        assert.equal(calls.length, 0);
    });

    it('asks another explorer for the header when the first one fails', async () => {
        const { adapter } = setup((url) => {
            if (url.includes('blockstream')) return new Response('<html>', { status: 200 });
            return new Response(url.includes('block-height') ? HASH : '02'.repeat(80));
        });
        assert.deepEqual(await adapter.blockHeader(1), new Uint8Array(80).fill(2));
    });
});
