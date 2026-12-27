import assert from 'node:assert/strict';
import { beforeEach, describe, it, type TestContext } from 'node:test';
import { SIGNATURE_ID } from '@comun/core/issuance';
import { generateKeyPair, type KeyPair } from '@comun/core/pqc';
import { signingEntry } from '@comun/core/signing';
import { isIssuedBy, issueCertificate, readPersonCertificate } from '@comun/core/x509';
import { claim, claimSignature, readOffer } from '../extension/src/issuance.js';
import { type AppDeps, createApp } from '../src/api/http/hono-app.js';
import type { Chain, Hex } from '../src/app/ports/chain.port.js';
import type { KeyStore } from '../src/app/ports/key-store.port.js';
import type { Identification, Identified } from '../src/app/use-cases/identification/identification.js';
import type { IssuanceDeps } from '../src/app/use-cases/issuance/issuer.js';
import { RegisterCertificatesHandler } from '../src/app/use-cases/issuance/register-certificates.handler.js';
import { CERTIFICATE, CERTIFICATES } from '../src/domain/entities/registry.js';
import { type SigningCertificate, signingExpiryOf } from '../src/domain/entities/signing-certificate.js';
import { ChainUnavailableError, RegistryRejection } from '../src/domain/errors.js';
import { MemoryOneTimeStore } from '../src/infrastructure/memory/one-time-store.js';
import { FictionalResidents } from '../src/infrastructure/residents/fictional-residents.js';

const ISSUER_URL = 'https://comun.example.org/comun/api/public/issuer';
const [ANA, OMAR] = ['99999999R', 'X0000000T'];
const ACCOUNT: Hex = '0x00000000000000000000000000000000000000a1';
const authority = { code: 'PRB000003', name: 'Entidad (simulada)', account: ACCOUNT, removedAt: 0n };
const organism = { code: 'PRB000009', name: 'Ayuntamiento (simulado)', account: ACCOUNT, removedAt: 0n };
const [authorityKeys, organismKeys] = [generateKeyPair(), generateKeyPair()];
const certify = (subject: { code: string; name: string }, { publicKey }: KeyPair, isAuthority = false) =>
    issueCertificate({
        subject,
        publicKey,
        issuer: { ...authority, ...authorityKeys },
        notBefore: new Date('2026-01-01'),
        notAfter: new Date('2036-01-01'),
        isAuthority,
    });
const root = certify(authority, authorityKeys, true);
const open = (der: Uint8Array) => [{ certificate: `0x${Buffer.from(der).toString('hex')}`, validUntil: 0n }];

let saved: SigningCertificate[];
let onChain: Map<string, { root: Uint8Array; revoked: boolean }>;
let custody: KeyPair[];
let chainDown: boolean;
let logged: string[];
let deps: IssuanceDeps;
let app: ReturnType<typeof createApp>;

const reach = () => {
    if (chainDown) throw new ChainUnavailableError('down');
};
const chain = {
    registry: async () => (
        reach(),
        {
            organisms: [
                {
                    ...organism,
                    authority: authority.code,
                    documentTypes: CERTIFICATES,
                    keys: open(certify(organism, organismKeys)),
                },
            ],
            authorities: [{ ...authority, keys: open(root) }],
        }
    ),
    registeredAt: async (id: string) => (reach(), onChain.has(id) ? new Date() : null),
    documentOwner: async (id: string) =>
        onChain.has(id) ? { organism: organism.code, documentType: CERTIFICATE } : null,
    registerCertificates: async (_: Hex, entries: Parameters<Chain['registerCertificates']>[1]) => {
        for (const { documentId, root } of entries) {
            assert.ok(!onChain.has(documentId), 'registered twice');
            onChain.set(documentId, { root, revoked: false });
        }
    },
    revokeDocument: async (_: Hex, id: string) => {
        const document = onChain.get(id)!;
        if (document.revoked) throw new RegistryRejection('AlreadyRevoked');
        document.revoked = true;
    },
} as unknown as Chain;

// Como la tabla, con su índice único.
const signings: IssuanceDeps['signings'] = {
    create: async (certificate) => {
        assert.ok(!saved.some(({ idNumber, revokedAt }) => idNumber === certificate.idNumber && !revokedAt));
        saved.push({ ...certificate });
    },
    current: async (_, idNumber) => saved.find((item) => item.idNumber === idNumber && !item.revokedAt) ?? null,
    unregistered: async (_, now, limit) =>
        saved
            .filter(({ registeredAt, expiresAt }) => !registeredAt && expiresAt > now)
            .slice(0, limit)
            .map((item) => ({ ...item })),
    complete: async ({ documentId }, done) =>
        void Object.assign(
            saved.find((item) => item.documentId === documentId)!,
            done,
        ),
};

beforeEach((test) => {
    [saved, onChain, chainDown, logged] = [[], new Map(), false, []];
    custody = [authorityKeys, organismKeys];
    const { mock } = test as TestContext;
    for (const level of ['log', 'warn', 'error'] as const) {
        mock.method(console, level, (...args: unknown[]) => void logged.push(args.map(String).join(' ')));
    }
    // La cartera de verdad contra el emisor, sin red.
    mock.method(globalThis, 'fetch', (url: string, init?: RequestInit) => {
        const path = new URL(url).pathname
            .replace(/^\/\.well-known\/([\w-]+)\/comun\/api\/public\/issuer$/, '/comun/api/public/issuer/$1')
            .replace('/comun', '');
        return app.request(path, init);
    });
    deps = {
        organization: 'org-1',
        issuer: organism.code,
        issuerUrl: ISSUER_URL,
        chain,
        keys: {
            hasAccount: async () => true,
            keyPair: async (publicKey: Uint8Array) =>
                custody.find((pair) => Buffer.from(pair.publicKey).equals(publicKey)) ?? null,
        } as unknown as KeyStore,
        residents: new FictionalResidents(),
        identification: { identified: new MemoryOneTimeStore<Identified>(300) } as unknown as Identification,
        certificates: { unregistered: async () => [] } as unknown as IssuanceDeps['certificates'],
        signings,
        printer: {} as IssuanceDeps['printer'],
        offers: new MemoryOneTimeStore(300),
        tokens: new MemoryOneTimeStore(300),
        nonces: new MemoryOneTimeStore(300),
    };
    app = createApp({ issuance: deps } as AppDeps);
});

const post = async (path: string, code: string, browser = 'mine') => {
    const response = await app.request(`/api/public/issuer${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `comun_browser=${browser}` },
        body: JSON.stringify({ code }),
    });
    return { status: response.status, body: await response.json() };
};
const identify = (idNumber: string) =>
    deps.identification.identified.issue({ person: { idNumber, name: 'Elena Ruiz Gómez' }, browser: 'mine' });
const ask = async (idNumber = ANA) => (await post('/signatures', identify(idNumber))).body;
const create = async (idNumber = ANA, keys = generateKeyPair()) => {
    const code = readOffer((await ask(idNumber)).offer, ISSUER_URL, SIGNATURE_ID)!;
    return claimSignature(ISSUER_URL, code, keys);
};
const register = () => new RegisterCertificatesHandler(deps).execute();

describe('the signature of a person', () => {
    it('is certified for a year by who certifies the issuer', async () => {
        const keys = generateKeyPair();
        const { resident, signature } = await ask();
        assert.deepEqual([resident, signature], [{ idNumber: ANA, name: 'Ana García López' }, null]);

        const der = await create(ANA, keys);
        const info = readPersonCertificate(der)!;
        assert.deepEqual(info.subject, { idNumber: ANA, name: 'Ana García López' });
        assert.deepEqual(info.publicKey, keys.publicKey);
        assert.ok(isIssuedBy(der, root));
        assert.ok(info.notBefore < new Date());
        assert.deepEqual(info.notAfter, saved[0].expiresAt);

        const after = await ask();
        assert.equal(after.signature.expires_at * 1000, info.notAfter.getTime());
        assert.match(after.signature.since, /^\d{4}-\d\d-\d\d$/);
        assert.equal((await ask(OMAR)).signature, null);
    });

    it('ends when the same day of the next year does, in Spain', () => {
        assert.equal(signingExpiryOf(20261226).toISOString(), '2027-12-26T23:00:00.000Z');
        assert.equal(signingExpiryOf(20280229).toISOString(), '2029-03-01T23:00:00.000Z');
    });

    it('leaves only its root on the chain, once', async () => {
        const der = await create();
        await register();
        await register();
        const { documentId, root: expected } = signingEntry(der)!;
        assert.deepEqual([...onChain], [[documentId, { root: expected, revoked: false }]]);
        assert.ok(saved[0].registeredAt);
    });

    it('replaces the previous one', async () => {
        const [first] = [await create(), await register()];
        const second = await create();
        await register();
        assert.equal(onChain.get(signingEntry(first)!.documentId)!.revoked, true);
        assert.equal(onChain.get(signingEntry(second)!.documentId)!.revoked, false);
        assert.deepEqual(
            saved.map(({ revokedAt }) => revokedAt !== null),
            [true, false],
        );
    });

    it('is revoked without the wallet, once per identification', async () => {
        await create();
        await create(OMAR);
        await register();
        const { revocation } = await ask();
        assert.equal((await post('/signatures/revocation', revocation, 'another')).status, 400);
        assert.equal((await post('/signatures/revocation', revocation)).status, 400, 'used');
        const again = (await ask()).revocation;
        assert.equal((await post('/signatures/revocation', again)).status, 200);
        assert.deepEqual(
            [...onChain.values()].map(({ revoked }) => revoked),
            [true, false],
        );
        assert.equal((await ask()).signature, null);
        // Sin nada que anular, no falla.
        assert.equal((await post('/signatures/revocation', (await ask()).revocation)).status, 200);
    });

    it('never gets to the chain if it is revoked before', async () => {
        await create();
        await post('/signatures/revocation', (await ask()).revocation);
        await register();
        assert.equal(onChain.size, 0);
    });

    it('is revoked on the chain too if it was on its way', async () => {
        const der = await create();
        const { documentId } = signingEntry(der)!;
        await post('/signatures/revocation', (await ask()).revocation);
        onChain.set(documentId, { root: saved[0].root, revoked: false });
        await register();
        assert.equal(onChain.get(documentId)!.revoked, true);
        assert.ok(saved[0].registeredAt);
    });

    it('changes nothing if the chain does not answer', async () => {
        await create();
        await register();
        const { revocation, offer } = await ask();
        chainDown = true;
        assert.equal((await post('/signatures/revocation', revocation)).status, 503);
        const code = readOffer(offer, ISSUER_URL, SIGNATURE_ID)!;
        await assert.rejects(claimSignature(ISSUER_URL, code, generateKeyPair()), /503/);
        assert.equal(saved.length, 1);
        assert.equal(saved[0].revokedAt, null);
    });

    it('can be revoked, but not created, if nobody can certify it', async () => {
        await create();
        custody = [organismKeys];
        assert.equal((await post('/signatures', identify(OMAR))).status, 503);
        assert.equal((await post('/signatures/revocation', (await ask()).revocation)).status, 200);
        assert.ok(saved[0].revokedAt);
    });

    it('is not what an offer for another certificate gives', async () => {
        const { offer } = await ask();
        assert.equal(readOffer(offer, ISSUER_URL), null);
        const [code, other] = [
            readOffer(offer, ISSUER_URL, SIGNATURE_ID)!,
            deps.offers.issue({ person: { idNumber: ANA, name: 'Ana' }, configuration: 'empadronamiento' }),
        ];
        await assert.rejects(claim(ISSUER_URL, code, generateKeyPair().seed), /401/);
        await assert.rejects(claimSignature(ISSUER_URL, other, generateKeyPair()), /401/);
        assert.equal(saved.length, 0);
    });

    it('needs who identified, in the browser that started', async () => {
        assert.equal((await post('/signatures', 'nope')).status, 400);
        assert.equal((await post('/signatures', identify(ANA), 'another')).status, 400);
    });

    it('leaves nothing personal in the logs', async () => {
        await create();
        custody = [];
        await post('/signatures', identify(OMAR));
        assert.ok(logged.length > 0);
        assert.doesNotMatch(logged.join('\n'), /99999999|X0000000|Ana|Omar/);
    });
});
