import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { AUTHORITY_CONTEXT, generateKeyPair, type KeyPair, verify } from '@comun/core/pqc';
import { issueCertificate, readCertificate, toPem } from '@comun/core/x509';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { CracoaEnv } from '@raventoolslabs/cracoa-app-kit/server';
import { createMiddleware } from 'hono/factory';
import { type AppDeps, createApp } from '../src/api/http/hono-app.js';
import type { AnnouncementRepository } from '../src/app/ports/announcement.repository.js';
import type { Chain, Hex } from '../src/app/ports/chain.port.js';
import type { KeyStore } from '../src/app/ports/key-store.port.js';
import type { ProposalRecord, ProposalRepository } from '../src/app/ports/proposal.repository.js';
import { type ProposedChange, type Registry, startOfDay } from '../src/domain/entities/registry.js';
import { RegistryRejection } from '../src/domain/errors.js';

const DAY = 86_400_000;
const hex = (bytes: Uint8Array): Hex => `0x${Buffer.from(bytes).toString('hex')}`;
const account = (n: number): Hex => `0x${String(n).padStart(40, '0')}`;

const certificateOf = (
    subject: { code: string; name: string },
    pair: KeyPair,
    { isAuthority = true, issuer = { ...subject, ...pair }, from = -DAY, to = DAY } = {},
) =>
    issueCertificate({
        subject,
        publicKey: pair.publicKey,
        issuer,
        notBefore: new Date(Date.now() + from),
        notAfter: new Date(Date.now() + to),
        isAuthority,
    });

const REGISTRAR = { code: 'PRB000001', name: 'Registro Común (simulado)', ...generateKeyPair() };
const ONE = { code: 'PRB000003', name: 'Entidad Certificadora Uno (simulada)', ...generateKeyPair() };
const TWO = { code: 'PRB000004', name: 'Entidad Certificadora Dos (simulada)', ...generateKeyPair() };
const START = BigInt(Math.floor(Date.now() / 1000) - 10 * 86_400);
const keyOf = (certificate: Uint8Array) => ({
    certificate: hex(certificate),
    endorsement: '0x' as Hex,
    validFrom: START,
    validUntil: 0n,
    closure: 0,
});

const [ISSUED, UNKNOWN, ANNOUNCEMENT] = ['1', '2', '3'].map((digit) => digit.repeat(30));

let registry: Registry;
let pending: { id: number; change: ProposedChange }[];
let records: (ProposalRecord & { organization: string })[];
let custody: KeyPair[];
let calls: unknown[][];

const chain = {
    registry: async () => registry,
    pendingProposals: async () => pending,
    propose: async (change: ProposedChange) => pending.push({ id: 7, change }) && 7,
    confirm: async (id: number) => {
        if (!pending.some((entry) => entry.id === id)) throw new RegistryRejection('NotPending');
        calls.push(['confirm', id]);
    },
    reject: async (id: number) => void calls.push(['reject', id]),
    addOrganism: async (...args: unknown[]) => void calls.push(['addOrganism', ...args]),
    setOrganismKey: async (...args: unknown[]) => void calls.push(['setOrganismKey', ...args]),
    revokeOrganismKey: async (...args: unknown[]) => void calls.push(['revokeOrganismKey', ...args]),
    removeOrganism: async (...args: unknown[]) => void calls.push(['removeOrganism', ...args]),
    documentOwner: async (id: string) =>
        id === UNKNOWN ? null : { organism: REGISTRAR.code, documentType: id === ANNOUNCEMENT ? 8 : 11 },
    revokeDocument: async (from: Hex, id: string) => {
        if (calls.some(([name, , revoked]) => name === 'revokeDocument' && revoked === id)) {
            throw new RegistryRejection('AlreadyRevoked');
        }
        calls.push(['revokeDocument', from, id]);
    },
} as unknown as Chain;
const keys = {
    hasAccount: async () => true,
    reserveAccounts: async () => [account(1), account(3), account(8), account(9)],
    keyPair: async (publicKey: Uint8Array) =>
        custody.find((pair) => Buffer.from(pair.publicKey).equals(publicKey)) ?? null,
    createKeyPair: async () => custody[custody.push(generateKeyPair()) - 1],
} as KeyStore;
const proposals: ProposalRepository = {
    list: async (organization) => records.filter((record) => record.organization === organization),
    create: async (id, { organization, userId, name }) =>
        void records.push({ id, organization, proposedBy: { userId, name }, proposedAt: new Date() }),
    resolve: async (id) => void (records = records.filter((record) => record.id !== id)),
};

const app = createApp({
    chain,
    keys,
    proposals,
    announcements: { list: async () => [] } as unknown as AnnouncementRepository,
    onConfirmed: () => void calls.push(['announce']),
    adminOrganization: 'org-1',
    auth: createMiddleware<CracoaEnv>(async (c, next) => {
        const id = c.req.header('x-user')!;
        const role = id === 'reader' ? 'user' : 'admin';
        c.set('cracoa', { user: { id, name: id, email: '', role, organization: { id: 'org-1' } } } as never);
        await next();
    }),
    mcpAuth: createMiddleware(async (_, next) => next()),
} as AppDeps);

const request = (user: string, method: string, path: string, body: unknown = {}) =>
    app.request(`/api/registry${path}`, {
        method,
        headers: { 'x-user': user, 'content-type': 'application/json' },
        body: method === 'POST' ? JSON.stringify(body) : undefined,
    });
const errorOf = async (response: Response) => {
    assert.equal(response.status, 400);
    return ((await response.json()) as { error: string }).error;
};

beforeEach(() => {
    [pending, records, calls, custody] = [[], [], [], [REGISTRAR, ONE]];
    registry = {
        registrar: REGISTRAR.code,
        bulletin: 'PRB000002',
        organisms: [
            {
                ...REGISTRAR,
                account: account(1),
                authority: ONE.code,
                documentTypes: 0n,
                documents: 0,
                addedAt: START,
                removedAt: 0n,
                keys: [keyOf(certificateOf(REGISTRAR, REGISTRAR, { isAuthority: false, issuer: ONE }))],
            },
        ],
        authorities: [
            { ...ONE, account: account(3), acceptedAt: START, removedAt: 0n, keys: [keyOf(certificateOf(ONE, ONE))] },
        ],
    };
});

const accept = (overrides = {}) => ({
    type: 'accept',
    code: TWO.code,
    name: TWO.name,
    certificate: toPem(certificateOf(TWO, TWO)),
    ...overrides,
});

describe('two signatures', () => {
    it('needs a second person to accept an authority', async () => {
        assert.equal((await request('marta', 'POST', '/proposals', accept())).status, 201);
        const { change } = pending[0];
        assert.ok(change.type === 'accept');
        // La primera de reserva que no usa nadie, y con la inscripción firmada por el registrador.
        assert.equal(change.account, account(8));
        const bytes = (value: Hex) => new Uint8Array(Buffer.from(value.slice(2), 'hex'));
        assert.ok(verify(bytes(change.endorsement), bytes(change.certificate), REGISTRAR.publicKey, AUTHORITY_CONTEXT));

        assert.match(await errorOf(await request('marta', 'POST', '/proposals/7/confirm')), /otra persona/);
        assert.deepEqual(calls, []);

        const seen = async (user: string) => (await (await request(user, 'GET', '')).json()).proposals[0];
        assert.deepEqual([(await seen('marta')).mine, (await seen('luis')).mine], [true, false]);
        assert.equal((await seen('luis')).proposedBy, 'marta');

        assert.equal((await request('luis', 'POST', '/proposals/7/confirm')).status, 204);
        assert.deepEqual(calls, [['confirm', 7], ['announce']]);
    });

    it('does not confirm what nobody is known to have proposed', async () => {
        pending = [{ id: 7, change: { type: 'remove', code: ONE.code } }];
        records = [{ id: 7, organization: 'org-2', proposedBy: { userId: 'x', name: 'x' }, proposedAt: new Date() }];
        assert.match(await errorOf(await request('luis', 'POST', '/proposals/7/confirm')), /No consta/);
        assert.equal((await request('luis', 'POST', '/proposals/7/reject')).status, 204);
        assert.deepEqual(calls, [['reject', 7]]);
    });

    it('says why the registry refuses', async () => {
        records = [{ id: 7, organization: 'org-1', proposedBy: { userId: 'x', name: 'x' }, proposedAt: new Date() }];
        const response = await request('luis', 'POST', '/proposals/7/confirm');
        assert.equal(response.status, 409);
        assert.match((await response.json()).error, /ya está resuelta/);
        assert.equal(records.length, 1);
    });

    it('is only for administrators', async () => {
        assert.equal((await request('reader', 'GET', '')).status, 403);
        assert.equal((await request('reader', 'POST', '/proposals', accept())).status, 403);
        assert.equal(pending.length, 0);
    });

    it('refuses a certificate that is not what it says', async () => {
        const other = generateKeyPair();
        const cases: [object, RegExp][] = [
            [{ certificate: 'hola' }, /no es un certificado/],
            [
                { certificate: toPem(certificateOf(TWO, TWO)).replace(/[A-Za-z]{8}/g, 'AAAAAAAA') },
                /no es un certificado/,
            ],
            [{ certificate: toPem(certificateOf(ONE, ONE)) }, /es de PRB000003/],
            [{ certificate: toPem(certificateOf({ ...TWO, name: 'Otra (simulada)' }, TWO)) }, /es de «Otra/],
            [{ certificate: toPem(certificateOf(TWO, TWO, { isAuthority: false })) }, /no es de una entidad/],
            [{ certificate: toPem(certificateOf(TWO, TWO, { issuer: { ...TWO, ...other } })) }, /no es de una entidad/],
            [{ certificate: toPem(certificateOf(TWO, TWO, { from: -2 * DAY, to: -DAY })) }, /no está en vigor/],
            [{ name: 'Entidad Real' }, /simulad/],
            [{ code: ONE.code }, /ya está en el registro/],
            [{ type: 'set-key', code: ONE.code, certificate: toPem(certificateOf(ONE, ONE)) }, /la clave que ya tiene/],
            [{ type: 'remove', code: ONE.code }, /registrador o al boletín/],
            [{ type: 'remove', code: TWO.code }, /no está de alta/],
        ];
        for (const [overrides, reason] of cases) {
            assert.match(await errorOf(await request('marta', 'POST', '/proposals', accept(overrides))), reason);
        }
        assert.equal(pending.length, 0);
    });
});

describe('organisms', () => {
    it('adds one certified by the authority, that can only issue certificates', async () => {
        const organism = { code: 'PRB000010', name: 'Ayuntamiento de Prueba (simulado)', authority: ONE.code };
        assert.equal((await request('marta', 'POST', '/organisms', organism)).status, 201);

        const [[, authority, added]] = calls as [[string, Hex, Record<string, unknown>]];
        assert.equal(authority, account(3));
        assert.equal(added.account, account(8));
        assert.equal(added.documentTypes, 1n << 11n);
        const info = readCertificate(added.certificate as Uint8Array)!;
        assert.deepEqual([info.subject.code, info.issuer.code, info.isAuthority], [organism.code, ONE.code, false]);

        custody = [REGISTRAR];
        assert.match(await errorOf(await request('marta', 'POST', '/organisms', organism)), /no puede certificar/);
    });

    it('adds one that only puts the date on signatures, and keeps that with a new key', async () => {
        const tsa = { code: 'PRB000006', name: 'Sellado de Tiempo (simulado)', authority: ONE.code };
        assert.equal((await request('marta', 'POST', '/organisms', { ...tsa, role: 'timestamper' })).status, 201);
        const added = calls[0][2] as { documentTypes: bigint; certificate: Uint8Array };
        assert.equal(added.documentTypes, 0n);
        assert.equal(readCertificate(added.certificate)?.isTimestamper, true);

        const [first] = registry.organisms;
        registry.organisms.push({ ...first, ...tsa, documentTypes: 0n, keys: [keyOf(added.certificate)] });
        const { organisms } = await (await request('marta', 'GET', '')).json();
        assert.deepEqual(
            organisms.map(({ timestamps }: { timestamps: boolean }) => timestamps),
            [false, true],
        );
        for (const [code, isTimestamper] of [
            [tsa.code, true],
            [REGISTRAR.code, false],
        ] as const) {
            calls = [];
            assert.equal((await request('marta', 'POST', `/organisms/${code}/key`)).status, 204);
            assert.equal(readCertificate(calls[0][3] as Uint8Array)?.isTimestamper, isTimestamper);
        }
        const other = { ...tsa, code: 'PRB000011', role: 'other' };
        assert.equal((await request('marta', 'POST', '/organisms', other)).status, 400);
    });

    it('revokes from a day in Spain, never a future one', async () => {
        const path = `/organisms/${REGISTRAR.code}/revocation`;
        const day = (offset: number) =>
            new Date(Date.now() + offset * DAY).toLocaleDateString('sv', { timeZone: 'Europe/Madrid' });

        assert.equal((await request('marta', 'POST', path, { key: 0, since: day(-2) })).status, 204);
        // El día en que empezó a valer, desde el primer momento.
        assert.equal((await request('marta', 'POST', path, { key: 0, since: day(-10) })).status, 204);
        assert.deepEqual(
            calls.map(([, , , , since]) => since),
            [startOfDay(day(-2)), START],
        );
        assert.match(await errorOf(await request('marta', 'POST', path, { key: 0, since: day(1) })), /futura/);
        assert.match(await errorOf(await request('marta', 'POST', path, { key: 3, since: day(0) })), /no está/);
        assert.match(await errorOf(await request('marta', 'POST', path, { key: 0, since: 'ayer' })), /fecha/);

        assert.equal(startOfDay('2027-01-15'), BigInt(Date.parse('2027-01-14T23:00:00Z') / 1000));
        assert.equal(startOfDay('2027-07-15'), BigInt(Date.parse('2027-07-14T22:00:00Z') / 1000));
    });

    it('keeps the ones the registry needs', async () => {
        assert.match(await errorOf(await request('marta', 'DELETE', `/organisms/${REGISTRAR.code}`)), /sin este/);
        assert.deepEqual(calls, []);
    });
});

describe('MCP', () => {
    it('only reads what is already public', async () => {
        const client = new Client({ name: 'test', version: '1' });
        await client.connect(
            new StreamableHTTPClientTransport(new URL('http://app/mcp'), {
                fetch: async (url, init) => app.request(String(url), init),
            }),
        );
        const { tools } = await client.listTools();
        assert.deepEqual(
            tools.map(({ name, annotations }) => [name, annotations?.readOnlyHint]),
            [
                ['get_registry', true],
                ['list_announcements', true],
            ],
        );
        const { content } = await client.callTool({ name: 'get_registry', arguments: {} });
        const [{ text }] = content as { text: string }[];
        assert.equal(JSON.parse(text).organisms[0].code, REGISTRAR.code);
        assert.doesNotMatch(text, /proposals|canCertify/);
    });
});

describe('revoking a certificate', () => {
    const revoke = (id: string, user = 'marta') => request(user, 'POST', `/certificates/${id}/revocation`);

    it('uses the account of who issued it, and only once', async () => {
        assert.equal((await revoke(ISSUED)).status, 204);
        assert.deepEqual(calls, [['revokeDocument', account(1), ISSUED]]);
        assert.equal((await revoke(ISSUED)).status, 409);
    });

    it('rejects what is not a registered certificate', async () => {
        assert.match(await errorOf(await revoke(UNKNOWN)), /no está en el registro/);
        assert.match(await errorOf(await revoke(ANNOUNCEMENT)), /anuncio/);
        assert.match(await errorOf(await revoke('corto')), /identificador/);
        assert.deepEqual(calls, []);
    });

    it('is only for administrators', async () => {
        assert.equal((await revoke(ISSUED, 'reader')).status, 403);
        assert.deepEqual(calls, []);
    });
});
