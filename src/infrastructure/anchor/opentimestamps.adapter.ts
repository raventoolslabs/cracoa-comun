import type { PendingAnchor } from '@comun/core/anchor';
import { Timestamper } from '../../app/ports/timestamper.port.js';

const POOLS = [
    'https://a.pool.opentimestamps.org',
    'https://b.pool.opentimestamps.org',
    'https://a.pool.eternitywall.com',
    'https://ots.btc.catallaxy.com',
];
// La dirección del calendario viene dentro de la prueba: solo se llama a los conocidos.
const CALENDARS = new Set([
    'https://alice.btc.calendar.opentimestamps.org',
    'https://bob.btc.calendar.opentimestamps.org',
    'https://finney.calendar.eternitywall.com',
    'https://btc.calendar.catallaxy.com',
]);
const EXPLORERS = ['https://blockstream.info/api', 'https://mempool.space/api'];
const TIMEOUT_MS = 10_000;
const MAX_REPLY_BYTES = 10_000;

export class OpenTimestampsAdapter implements Timestamper {
    constructor(private readonly request: typeof fetch = fetch) {}

    async submit(root: Uint8Array): Promise<Uint8Array[]> {
        const results = await Promise.allSettled(
            POOLS.map(async (pool) => {
                const res = await this.call(`${pool}/digest`, { method: 'POST', body: new Uint8Array(root) });
                if (!res.ok) throw new Error(`${pool} answered ${res.status}`);
                return this.bytes(res);
            }),
        );
        const replies = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
        if (replies.length === 0) {
            throw new AggregateError(
                results.flatMap((result) => (result.status === 'rejected' ? [result.reason] : [])),
                'No OpenTimestamps calendar answered',
            );
        }
        return replies;
    }

    async upgrade({ calendar, commitment }: PendingAnchor): Promise<Uint8Array | null> {
        if (!CALENDARS.has(calendar)) return null;
        const res = await this.call(`${calendar}/timestamp/${Buffer.from(commitment).toString('hex')}`);
        // 404 hasta que su transacción se confirma, unas horas después.
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`${calendar} answered ${res.status}`);
        return this.bytes(res);
    }

    async blockHeader(height: number): Promise<Uint8Array> {
        const errors: unknown[] = [];
        for (const explorer of EXPLORERS) {
            try {
                const hash = await this.text(`${explorer}/block-height/${height}`);
                if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error(`${explorer} returned an invalid block hash`);
                const header = await this.text(`${explorer}/block/${hash}/header`);
                if (!/^[0-9a-f]{160}$/.test(header)) throw new Error(`${explorer} returned an invalid header`);
                return new Uint8Array(Buffer.from(header, 'hex'));
            } catch (error) {
                errors.push(error);
            }
        }
        throw new AggregateError(errors, `No explorer returned the header of block ${height}`);
    }

    private call(url: string, init: RequestInit = {}) {
        return this.request(url, {
            ...init,
            headers: { accept: 'application/vnd.opentimestamps.v1' },
            // Una redirección saltaría la lista de calendarios conocidos.
            redirect: 'error',
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
    }

    private async bytes(res: Response): Promise<Uint8Array> {
        const body = new Uint8Array(await res.arrayBuffer());
        if (body.length > MAX_REPLY_BYTES) throw new Error('The calendar reply is too long');
        return body;
    }

    private async text(url: string): Promise<string> {
        const res = await this.request(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!res.ok) throw new Error(`${url} answered ${res.status}`);
        return (await res.text()).trim();
    }
}
