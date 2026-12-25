import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { CracoaEnv, CracoaSession } from '@raventoolslabs/cracoa-app-kit/server';
import { createMiddleware } from 'hono/factory';
import { createApp } from '../src/api/http/hono-app.js';
import { ItemRepository } from '../src/app/ports/item.repository.js';
import { Item, itemErrors } from '../src/domain/entities/item.js';

const SESSION = {
    user: { id: 'u1', email: 'ana@example.com', organization: { id: 'org-1', name: 'Acme' } },
    groupIds: [],
    token: 't',
} as unknown as CracoaSession;

// Sin Cracoa ni Postgres: la sesión y el token del agente, fijos; los items, en memoria.
const setup = () => {
    const saved: Item[] = [];
    const items: ItemRepository = {
        list: async (organization) => saved.filter((item) => item.organization === organization),
        create: async (item) => void saved.push(item),
    };
    const app = createApp({
        items,
        announcements: {} as never,
        chain: {} as never,
        keys: {} as never,
        adminOrganization: 'org-1',
        auth: createMiddleware<CracoaEnv>(async (c, next) => {
            c.set('cracoa', SESSION);
            await next();
        }),
        mcpAuth: createMiddleware<CracoaEnv>(async (c, next) => {
            c.set('cracoaCaller', { userId: 'u2', email: 'bea@example.com', organization: 'org-1' });
            await next();
        }),
        completion: () => ({ complete: async ({ prompt }) => `Resumen de:\n${prompt}` }),
    });

    return { app, saved };
};

const post = (path: string, body: unknown) =>
    ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) as const;

describe('items', () => {
    it('needs a title of up to 200 characters', () => {
        assert.deepEqual(itemErrors({ title: 'Comprar sillas' }), []);
        assert.equal(itemErrors({ title: '  ' }).length, 1);
        assert.equal(itemErrors({ title: 'x'.repeat(201) }).length, 1);
        assert.equal(itemErrors({ title: 'Sillas', notes: 3 }).length, 1);
    });

    it('creates and lists them for the organization of the session', async () => {
        const { app, saved } = setup();

        assert.equal((await app.request('/api/items', post('/api/items', { title: 'Sillas' }))).status, 201);
        assert.equal((await app.request('/api/items', post('/api/items', { title: '' }))).status, 400);

        const { items } = (await (await app.request('/api/items')).json()) as { items: Item[] };
        assert.deepEqual(
            items.map((item) => [item.title, item.organization, item.createdBy]),
            [['Sillas', 'org-1', 'u1']],
        );
        assert.equal(saved.length, 1);
    });

    it('summarizes them with the model of Cracoa', async () => {
        const { app } = setup();
        await app.request('/api/items', post('/api/items', { title: 'Sillas', notes: 'seis' }));

        const { text } = (await (await app.request('/api/items/summary', { method: 'POST' })).json()) as {
            text: string;
        };
        assert.equal(text, 'Resumen de:\n- Sillas: seis');
    });
});

describe('mcp', () => {
    // Como lo llama Cracoa: un cliente MCP de verdad contra /mcp.
    const connect = async () => {
        const { app, saved } = setup();
        const client = new Client({ name: 'test', version: '1.0.0' });
        await client.connect(
            new StreamableHTTPClientTransport(new URL('http://app/mcp'), {
                fetch: async (url, init) => app.request(String(url), init),
            }),
        );
        return { client, saved };
    };

    it('publishes its instructions and which tools only read', async () => {
        const { client } = await connect();
        const { tools } = await client.listTools();

        assert.match(client.getInstructions() ?? '', /items/);
        assert.deepEqual(
            tools.map((tool) => [tool.name, tool.annotations?.readOnlyHint ?? false]),
            [
                ['list_items', true],
                ['create_item', false],
            ],
        );
    });

    it('acts in the name of whoever Cracoa says, and validates like the API', async () => {
        const { client, saved } = await connect();

        await client.callTool({ name: 'create_item', arguments: { title: 'Mesas' } });
        const invalid = await client.callTool({ name: 'create_item', arguments: { title: '' } });

        assert.deepEqual(
            saved.map((item) => [item.title, item.createdBy]),
            [['Mesas', 'u2']],
        );
        assert.equal(invalid.isError, true);
    });
});
