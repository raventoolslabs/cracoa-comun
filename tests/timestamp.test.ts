import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { generateKeyPair, type KeyPair } from '@comun/core/pqc';
import { imprintOf, readTimestamp } from '@comun/core/timestamp';
import { issueCertificate } from '@comun/core/x509';
import { createMiddleware } from 'hono/factory';
import { type AppDeps, createApp } from '../src/api/http/hono-app.js';
import type { Chain, Hex } from '../src/app/ports/chain.port.js';
import type { KeyStore } from '../src/app/ports/key-store.port.js';
import type { Registry } from '../src/domain/entities/registry.js';

const TSA = 'PRB000006';
const authority = { code: 'PRB000003', name: 'Entidad (simulada)', ...generateKeyPair() };
const tsa = generateKeyPair();
const signature = crypto.getRandomValues(new Uint8Array(3309));
const imprint = Buffer.from(imprintOf(signature)).toString('hex');

const keyFor = (isTimestamper: boolean, validUntil = 0n) => {
    const [notBefore, notAfter] = [new Date('2026-01-01'), new Date('2036-01-01')];
    const subject = { code: TSA, name: 'Sellado (simulado)' };
    const publicKey = tsa.publicKey;
    const der = issueCertificate({ subject, publicKey, issuer: authority, notBefore, notAfter, isTimestamper });
    const certificate: Hex = `0x${Buffer.from(der).toString('hex')}`;
    return { certificate, endorsement: '0x' as Hex, validFrom: 1n, validUntil, closure: 0 };
};

let organism: Partial<Registry['organisms'][number]>;
let custody: KeyPair[];
let app: ReturnType<typeof createApp>;

const start = (code: string | null) =>
    createApp({
        tsa: code,
        chain: {
            registry: async () => ({ organisms: [organism], authorities: [{ code: authority.code, removedAt: 0n }] }),
        } as unknown as Chain,
        keys: {
            keyPair: async (publicKey: Uint8Array) =>
                custody.find((pair) => Buffer.from(pair.publicKey).equals(publicKey)) ?? null,
        } as unknown as KeyStore,
        mcpAuth: createMiddleware(async () => {}),
    } as unknown as AppDeps);

beforeEach(() => {
    custody = [tsa];
    organism = { code: TSA, authority: authority.code, removedAt: 0n, keys: [keyFor(true)] };
    app = start(TSA);
});

const ask = (body: unknown = { imprint }, client = '10.0.0.1') =>
    app.request('/api/public/timestamp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': client },
        body: JSON.stringify(body),
    });

describe('the timestamping service', () => {
    it('puts the date on a signature, from its imprint alone', async () => {
        const response = await ask();
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('content-type'), 'application/timestamp-reply');
        const stamp = readTimestamp(new Uint8Array(await response.arrayBuffer()), signature);
        assert.ok(stamp && Math.abs(Date.now() - stamp.time.getTime()) < 5_000);
        for (const body of [null, {}, { imprint: 'ab' }, { imprint: imprint.toUpperCase() }]) {
            assert.equal((await ask(body)).status, 400);
        }
    });

    it('gives nothing that nobody would accept', async () => {
        const good = organism;
        const changes: Partial<typeof organism>[] = [
            { removedAt: 5n },
            { keys: [] },
            { keys: [keyFor(true, 5n)] },
            { keys: [keyFor(false)] },
            { code: 'PRB000007' },
            { authority: 'PRB000004' },
        ];
        for (const change of changes) {
            organism = { ...good, ...change };
            assert.equal((await ask()).status, 503, JSON.stringify(Object.keys(change)));
        }
        [organism, custody] = [good, []];
        assert.equal((await ask()).status, 503);
        app = start(null);
        assert.equal((await ask()).status, 503);
    });

    it('stops who asks too much, and nobody else', async () => {
        custody = [];
        for (let i = 0; i < 60; i++) assert.equal((await ask()).status, 503);
        custody = [tsa];
        assert.equal((await ask()).status, 429);
        assert.equal((await ask(undefined, '10.0.0.2')).status, 200);
    });
});
