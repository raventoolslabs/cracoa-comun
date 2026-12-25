import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import { DOCUMENT_REGISTRY, TRUST_REGISTRY, trustRegistryAbi } from '@comun/core/contracts';
import { generateKeyPair } from '@comun/core/pqc';
import type { CracoaEnv } from '@raventoolslabs/cracoa-app-kit/server';
import { createMiddleware } from 'hono/factory';
import { createPublicClient, encodeErrorResult, encodeFunctionResult, http, stringToHex } from 'viem';
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts';
import { type AppDeps, createApp } from '../src/api/http/hono-app.js';
import type { Chain, KeyHolder } from '../src/app/ports/chain.port.js';
import { BesuAdapter } from '../src/infrastructure/chain/besu.adapter.js';
import { FileKeyStore } from '../src/infrastructure/keys/file-key-store.js';

const CODES = [stringToHex('PRB000001')];

let directory: string;
let keys: FileKeyStore;
before(async () => {
    directory = await mkdtemp(join(tmpdir(), 'comun-keys-'));
    keys = new FileKeyStore(directory);
});
after(() => rm(directory, { recursive: true }));

const appWith = (deps: Partial<AppDeps>) =>
    createApp({
        keys,
        adminOrganization: 'org-1',
        mcpAuth: createMiddleware(async () => {}),
        ...deps,
    } as AppDeps);

describe('public reads', () => {
    // Hace de nodo: apunta lo que le llega y responde lo que toca.
    const received: { method: string; params: unknown[] }[] = [];
    let answer: object;
    const node = createServer(async (request, response) => {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk);
        received.push(JSON.parse(Buffer.concat(chunks).toString()));
        response.end(JSON.stringify({ jsonrpc: '2.0', id: 1, ...answer }));
    });
    let app: ReturnType<typeof createApp>;

    before(async () => {
        await new Promise<void>((resolve) => node.listen(0, '127.0.0.1', resolve));
        app = appWith({ chain: new BesuAdapter(`http://127.0.0.1:${(node.address() as AddressInfo).port}`, keys) });
    });
    after(() => node.close());
    beforeEach(() => void (received.length = 0));

    // El navegador de quien comprueba: viem, como si la ruta fuera un nodo.
    const browser = () =>
        createPublicClient({
            transport: http('http://app/api/public/chain', {
                retryCount: 0,
                fetchFn: async (url, init) => app.request(String(url), init),
            }),
        });
    const trust = { address: TRUST_REGISTRY, abi: trustRegistryAbi } as const;
    const post = (body: unknown) =>
        app.request('/api/public/chain', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
        });
    const ethCall = (...params: unknown[]) => ({ jsonrpc: '2.0', id: 1, method: 'eth_call', params });

    it('lets a browser read the registries as if it were a node', async () => {
        answer = {
            result: encodeFunctionResult({ abi: trustRegistryAbi, functionName: 'authorityCodes', result: CODES }),
        };
        assert.deepEqual(await browser().readContract({ ...trust, functionName: 'authorityCodes' }), CODES);
        assert.equal(received.length, 1);
    });

    it('passes on why a contract refuses', async () => {
        const data = encodeErrorResult({ abi: trustRegistryAbi, errorName: 'Unknown' });
        answer = { error: { code: 3, message: 'execution reverted', data } };
        await assert.rejects(
            browser().readContract({ ...trust, functionName: 'getAuthority', args: [CODES[0]] }),
            /Unknown/,
        );
    });

    it('refuses anything else without asking the node', async () => {
        const call = { to: DOCUMENT_REGISTRY, data: '0x1234' };
        const refused = [
            { ...ethCall(call, 'latest'), method: 'eth_sendRawTransaction' },
            ethCall({ ...call, to: '0x0000000000000000000000000000000000000001' }, 'latest'),
            ethCall({ ...call, from: TRUST_REGISTRY }, 'latest'),
            ethCall({ ...call, data: 'hola' }, 'latest'),
            ethCall({ ...call, data: `0x${'00'.repeat(1200)}` }, 'latest'),
            ethCall(call, '0x1'),
            ethCall(call, 'latest', { [TRUST_REGISTRY]: { code: '0x' } }),
            [ethCall(call, 'latest')],
            null,
        ];
        for (const body of refused) assert.equal((await post(body)).status, 400, JSON.stringify(body).slice(0, 120));
        assert.equal((await post(ethCall({ ...call, data: '0'.repeat(5000) }, 'latest'))).status, 413);
        assert.equal(received.length, 0);
    });

    it('says so when the chain is down', async () => {
        app = appWith({ chain: new BesuAdapter('http://127.0.0.1:1', keys) });
        assert.equal((await post(ethCall({ to: TRUST_REGISTRY, data: '0x' }, 'latest'))).status, 503);
    });
});

describe('key custody', () => {
    it('saves a new key before returning it, never over another and only for its owner', async () => {
        const [first, second] = [await keys.createKeyPair('PRB000009'), await keys.createKeyPair('PRB000009')];

        assert.deepEqual(await readdir(directory), ['PRB000009-1.seed', 'PRB000009-2.seed']);
        assert.equal((await stat(join(directory, 'PRB000009-1.seed'))).mode & 0o777, 0o600);
        for (const pair of [first, second]) assert.deepEqual(await keys.keyPair(pair.publicKey), pair);
        assert.equal(await keys.keyPair(generateKeyPair().publicKey), null);
        await assert.rejects(keys.createKeyPair('../../etc'), /Invalid holder code/);
    });

    it('does not repeat a malformed key in the error', async () => {
        const file = join(directory, 'broken.key');
        await writeFile(file, 'secret-content');
        await assert.rejects(keys.hasAccount(TRUST_REGISTRY), (error: Error) => {
            assert.match(error.message, /broken\.key/);
            return !error.message.includes('secret-content');
        });
        await rm(file);
    });
});

describe('registry status', () => {
    const request = async (role: string, organization: string, holders: KeyHolder[] = []) => {
        const app = appWith({
            chain: { blockNumber: async () => 7n, keyHolders: async () => holders } as unknown as Chain,
            auth: createMiddleware<CracoaEnv>(async (c, next) => {
                c.set('cracoa', { user: { role, organization: { id: organization } } } as never);
                await next();
            }),
        });
        return app.request('/api/registry/status');
    };

    it('is only for the administrators of the organization that keeps the registry', async () => {
        assert.equal((await request('admin', 'org-1')).status, 200);
        assert.equal((await request('user', 'org-1')).status, 403);
        assert.equal((await request('admin', 'org-2')).status, 403);
    });

    it('says which keys are missing on this server', async () => {
        const key = generatePrivateKey();
        await writeFile(join(directory, 'PRB000001.key'), key);
        const { publicKey } = await keys.createKeyPair('PRB000001');

        const response = await request('admin', 'org-1', [
            { code: 'PRB000001', account: privateKeyToAddress(key), publicKey },
            { code: 'PRB000002', account: TRUST_REGISTRY, publicKey: generateKeyPair().publicKey },
            { code: 'SIGNER_A', account: privateKeyToAddress(key), publicKey: null },
        ]);
        assert.deepEqual(await response.json(), {
            blockNumber: 7,
            missingKeys: [
                { code: 'PRB000002', key: 'account' },
                { code: 'PRB000002', key: 'signature' },
            ],
        });
    });
});
