import assert from 'node:assert/strict';
import { beforeEach, describe, it, type TestContext } from 'node:test';
import { documentIdOf } from '@comun/core/csv';
import {
    accessOf,
    type CertificateKey,
    disclose,
    dniCode,
    type Field,
    rootFromDisclosure,
    rootOf,
} from '@comun/core/disclosure';
import { certificateKeys, createProof, type Credential, PRE_AUTHORIZED_CODE } from '@comun/core/issuance';
import { generateKeyPair, type KeyPair, ROOT_CONTEXT, verify } from '@comun/core/pqc';
import { fingerprintOf, issueCertificate } from '@comun/core/x509';
import { createMiddleware } from 'hono/factory';
import { claim as claimForWallet, readOffer } from '../extension/src/issuance.js';
import { type AppDeps, createApp } from '../src/api/http/hono-app.js';
import type { CertificateRepository } from '../src/app/ports/certificate.repository.js';
import type { Chain, Hex } from '../src/app/ports/chain.port.js';
import type { KeyStore } from '../src/app/ports/key-store.port.js';
import type { ResidenceProver } from '../src/app/ports/residence-prover.port.js';
import type { Identification, Identified } from '../src/app/use-cases/identification/identification.js';
import type { IssuanceDeps } from '../src/app/use-cases/issuance/issuer.js';
import { RegisterCertificatesHandler } from '../src/app/use-cases/issuance/register-certificates.handler.js';
import { type Certificate, expiryOf } from '../src/domain/entities/certificate.js';
import { CERTIFICATES, type Registry } from '../src/domain/entities/registry.js';
import { MemoryOneTimeStore } from '../src/infrastructure/memory/one-time-store.js';
import { PdfCertificatePrinter } from '../src/infrastructure/pdf/certificate.printer.js';
import { FictionalResidents } from '../src/infrastructure/residents/fictional-residents.js';

const ISSUER_URL = 'https://comun.example.org/comun/api/public/issuer';
const NAME = 'Ayuntamiento de Madrid (simulado)';
const ACCOUNT: Hex = '0x00000000000000000000000000000000000000a1';
const authority = { code: 'PRB000003', name: 'Entidad (simulada)', ...generateKeyPair() };
const wallet = generateKeyPair();

let saved: Certificate[];
let onChain: Map<string, Record<string, unknown>>;
let batches: number;
let proven: Uint8Array[];
let proverFails: boolean;
let chainFails: 'before' | 'after' | null;
let custody: KeyPair[];
let organism: Registry['organisms'][number];
let deps: IssuanceDeps;
let app: ReturnType<typeof createApp>;

const keyOf = ({ publicKey }: KeyPair) => {
    const [notBefore, notAfter] = [new Date('2026-01-01'), new Date('2036-01-01')];
    const subject = { code: 'PRB000009', name: NAME };
    const certificate = issueCertificate({ subject, publicKey, issuer: authority, notBefore, notAfter });
    const hex: Hex = `0x${Buffer.from(certificate).toString('hex')}`;
    return { certificate: hex, endorsement: '0x' as Hex, validFrom: 1n, validUntil: 0n, closure: 0 };
};

const certificates: CertificateRepository = {
    create: async (certificate) => void saved.push(certificate),
    find: async (organization, documentId) =>
        saved.find((item) => item.organization === organization && item.documentId === documentId) ?? null,
    unregistered: async (organization, now, limit) =>
        saved
            .filter((item) => item.organization === organization && !item.registeredAt && item.expiresAt > now)
            .sort((a, b) => (a.documentId < b.documentId ? -1 : 1))
            .slice(0, limit)
            .map((item) => ({ ...item })),
    complete: async ({ documentId }, done) =>
        void Object.assign(
            saved.find((item) => item.documentId === documentId)!,
            done,
        ),
};
const chain = {
    registry: async () => ({ organisms: [organism], authorities: [{ code: authority.code, removedAt: 0n }] }),
    registeredAt: async (id: string) => (onChain.has(id) ? new Date() : null),
    registerCertificates: async (account: Hex, entries: Parameters<Chain['registerCertificates']>[1]) => {
        assert.equal(account, ACCOUNT);
        if (chainFails === 'before') throw new Error('chain down');
        // Como el contrato: si uno ya está, no entra ninguno.
        assert.ok(
            entries.every(({ documentId }) => !onChain.has(documentId)),
            'registered twice',
        );
        for (const { documentId, capturedOn, expiresAt, root } of entries) {
            onChain.set(documentId, { capturedOn, expiresAt, root });
        }
        batches++;
        if (chainFails === 'after') throw new Error('timeout');
    },
} as unknown as Chain;
const keys = {
    hasAccount: async () => true,
    keyPair: async (publicKey: Uint8Array) =>
        custody.find((pair) => Buffer.from(pair.publicKey).equals(publicKey)) ?? null,
} as unknown as KeyStore;

const prover: ResidenceProver = {
    prove: async (witness) => {
        if (proverFails) throw new Error('the prover ended with 1');
        proven.push(witness);
        return new Uint8Array([1, 2, 3]);
    },
};
/** Que termine lo que está en la cola. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 10));

const start = (issuance: IssuanceDeps | null, residenceProver: ResidenceProver | null = prover) =>
    createApp({
        issuance,
        certificates,
        prover: residenceProver,
        adminOrganization: 'org-1',
        mcpAuth: createMiddleware(async () => {}),
    } as unknown as AppDeps);

beforeEach(() => {
    [saved, onChain, batches, chainFails] = [[], new Map(), 0, null];
    [proven, proverFails] = [[], false];
    custody = [generateKeyPair()];
    organism = {
        code: 'PRB000009',
        name: NAME,
        account: ACCOUNT,
        authority: authority.code,
        keys: [keyOf(custody[0])],
        documentTypes: CERTIFICATES,
        documents: 0,
        addedAt: 1n,
        removedAt: 0n,
    };
    deps = {
        organization: 'org-1',
        issuer: organism.code,
        issuerUrl: ISSUER_URL,
        chain,
        keys,
        residents: new FictionalResidents(),
        identification: { identified: new MemoryOneTimeStore<Identified>(300) } as unknown as Identification,
        certificates,
        signings: { unregistered: async () => [] } as unknown as IssuanceDeps['signings'],
        printer: new PdfCertificatePrinter('https://comun.example.org'),
        offers: new MemoryOneTimeStore(300),
        tokens: new MemoryOneTimeStore(300),
        nonces: new MemoryOneTimeStore(300),
    };
    app = start(deps);
});

const call = async (path: string, init: RequestInit = {}) => {
    const response = await app.request(`/api/public/issuer${path}`, init);
    assert.equal(response.headers.get('cache-control'), 'no-store', path);
    return { status: response.status, body: await response.json() };
};
const post = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
    call(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
    });
/** No está entre las personas del padrón ficticio. */
const ELENA = { idNumber: '12345678Z', name: 'Elena Ruiz Gómez' };
/** Pide la oferta quien se ha identificado con Cl@ve, desde el mismo navegador. */
const ask = (idNumber: string) => {
    const code = deps.identification.identified.issue({ person: { idNumber, name: ELENA.name }, browser: 'mine' });
    return post('/offers', { code }, { Cookie: 'comun_browser=mine' });
};
const offerTo = async (idNumber: string): Promise<string> => {
    const { status, body } = await ask(idNumber);
    assert.equal(status, 201);
    assert.equal(body.offer.credential_issuer, ISSUER_URL);
    return body.offer.grants[PRE_AUTHORIZED_CODE]['pre-authorized_code'];
};
const redeem = (code: string, grant = PRE_AUTHORIZED_CODE) =>
    call('/token', {
        method: 'POST',
        body: new URLSearchParams({ grant_type: grant, 'pre-authorized_code': code }),
    });
const tokenFor = async (idNumber = '99999999R'): Promise<string> =>
    (await redeem(await offerTo(idNumber))).body.access_token;
const proof = async (issuer = ISSUER_URL) =>
    createProof(wallet, { issuer, nonce: (await post('/nonce')).body.c_nonce });
const claim = (token: string, jwt: string, configuration = 'empadronamiento') =>
    post(
        '/credential',
        { credential_configuration_id: configuration, proofs: { jwt: [jwt] } },
        { Authorization: `Bearer ${token}` },
    );
const issueTo = async (idNumber?: string): Promise<Credential> => {
    const { status, body } = await claim(await tokenFor(idNumber), await proof());
    assert.equal(status, 200, JSON.stringify(body));
    return body.credentials[0].credential;
};

describe('issuing', () => {
    it('gives the certificate to the wallet that proves its key', async () => {
        const credential = await issueTo();
        const fields = credential.fields.map(({ key, value, salt }) => ({
            key,
            value,
            salt: new Uint8Array(Buffer.from(salt, 'base64')),
        })) as Field<CertificateKey>[];
        const value = Object.fromEntries(fields.map((field) => [field.key, field.value]));

        assert.equal(value.name, 'Ana García López');
        assert.equal(value.holder_key, fingerprintOf(wallet.publicKey));
        assert.equal(value.dni_code, await dniCode('99999999R', credential.csv));
        assert.deepEqual(credential.organism, { code: organism.code, name: NAME });
        const signature = new Uint8Array(Buffer.from(credential.signature, 'base64'));
        assert.ok(verify(signature, rootOf(fields), custody[0].publicKey, ROOT_CONTEXT));
        assert.match(Buffer.from(credential.pdf, 'base64').toString('latin1'), /^%PDF-1\.7/);

        const [{ documentId, capturedOn, expiresAt }] = saved;
        assert.equal(documentId, documentIdOf(credential.csv));
        assert.equal(value.issued_on, String(capturedOn));
        assert.equal(credential.expires_at * 1000, expiresAt.getTime());
    });

    it('keeps neither the CSV, the PDF nor who it is', async () => {
        const { csv, pdf, fields } = await issueTo(ELENA.idNumber);
        const value = Object.fromEntries(fields.map((field) => [field.key, field.value]));
        assert.equal(value.name, ELENA.name);
        const kept = JSON.stringify(saved);
        for (const secret of [csv, pdf, ELENA.idNumber, ELENA.name, value.address]) assert.ok(!kept.includes(secret));

        // Con lo que se guarda se llega a la misma raíz.
        const [{ fields: stored, root }] = saved;
        for (const disclosure of disclose(stored, ['municipality', 'dni_code', 'registered_since', 'holder_key'])) {
            assert.deepEqual(rootFromDisclosure(disclosure), root);
        }
        assert.throws(() => disclose(stored, ['name']));
    });

    it('accepts each code once', async () => {
        const code = await offerTo('99999999R');
        const first = await redeem(code);
        assert.deepEqual(await redeem(code), { status: 400, body: { error: 'invalid_grant' } });

        const jwt = await proof();
        assert.equal((await claim(first.body.access_token, jwt)).status, 200);
        assert.deepEqual(await claim(first.body.access_token, await proof()), {
            status: 401,
            body: { error: 'invalid_token' },
        });
        // El nonce, tampoco con otro token.
        const token = await tokenFor();
        assert.deepEqual(await claim(token, jwt), { status: 400, body: { error: 'invalid_nonce' } });
        // Y ese token sigue valiendo.
        assert.equal((await claim(token, await proof())).status, 200);
        assert.equal(saved.length, 2);
    });

    it('issues once for two requests at the same time', async () => {
        const token = await tokenFor();
        const [a, b] = [await proof(), await proof()];
        const results = await Promise.all([claim(token, a), claim(token, b)]);
        assert.deepEqual(results.map(({ status }) => status).sort(), [200, 401]);
        assert.equal(saved.length, 1);
    });

    it('rejects what expired', async (t) => {
        t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
        const code = await offerTo('99999999R');
        const token = await tokenFor();
        const jwt = await proof();
        t.mock.timers.tick(299_000);
        const late = await tokenFor();
        t.mock.timers.tick(1_000);
        assert.equal((await redeem(code)).body.error, 'invalid_grant');
        assert.equal((await claim(token, await proof())).body.error, 'invalid_token');
        assert.equal((await claim(late, jwt)).body.error, 'invalid_nonce');
    });

    it('rejects a proof for another issuer, altered or missing', async () => {
        const token = await tokenFor();
        const good = await proof();
        const [header, payload, signature] = good.split('.');
        const other = createProof(generateKeyPair(), { issuer: ISSUER_URL, nonce: 'x' });
        const altered = [
            await proof('https://other.example.org'),
            `${header}.${payload}.${other.split('.')[2]}`,
            `${other.split('.')[0]}.${payload}.${signature}`,
            `${header}.${payload}`,
            'nope',
        ];
        for (const jwt of altered) assert.equal((await claim(token, jwt)).body.error, 'invalid_proof');
        assert.equal((await claim(token, good, 'other')).body.error, 'unknown_credential_configuration');
        const empty = await post('/credential', {}, { Authorization: `Bearer ${token}` });
        assert.equal(empty.body.error, 'invalid_credential_request');
        assert.equal((await post('/credential', {})).status, 401);
        assert.equal((await redeem('x', 'authorization_code')).body.error, 'unsupported_grant_type');
        assert.equal((await call('/token', { method: 'POST' })).body.error, 'invalid_request');
        assert.equal(saved.length, 0);
    });

    it('offers it once to who has identified, in the browser that started', async () => {
        const person = { idNumber: '99999999R', name: 'ANA GARCIA' };
        const identify = () => deps.identification.identified.issue({ person, browser: 'mine' });
        const redeemIn = (code: string, browser?: string) =>
            post('/offers', { code }, browser ? { Cookie: `comun_browser=${browser}` } : {});

        const code = identify();
        const { status, body } = await redeemIn(code, 'mine');
        assert.equal(status, 201);
        assert.deepEqual(body.resident, { idNumber: '99999999R', name: 'Ana García López' });
        assert.equal(body.offer.credential_issuer, ISSUER_URL);
        assert.equal((await redeemIn(code, 'mine')).status, 400, 'used');
        // Quien preparó la petición tiene el secreto y no el código; quien se identificó, al revés.
        assert.equal((await redeemIn('nope', 'mine')).status, 400);
        for (const browser of [undefined, 'another']) assert.equal((await redeemIn(identify(), browser)).status, 400);
    });

    it('offers nothing if the organism could not register it', async () => {
        const changes: Partial<typeof organism>[] = [{ removedAt: 5n }, { documentTypes: 1n }, { keys: [] }];
        const good = organism;
        for (const change of changes) {
            organism = { ...good, ...change };
            assert.equal((await ask('99999999R')).status, 503);
        }
        [organism, custody] = [good, []];
        assert.equal((await ask('99999999R')).status, 503);

        app = start(null);
        assert.deepEqual(await call('/openid-credential-issuer'), {
            status: 503,
            body: { error: 'temporarily_unavailable' },
        });
    });

    it('describes itself', async () => {
        const { body } = await call('/openid-credential-issuer');
        assert.equal(body.credential_issuer, ISSUER_URL);
        assert.equal(body.credential_endpoint, `${ISSUER_URL}/credential`);
        assert.equal((await call('/oauth-authorization-server')).body.token_endpoint, `${ISSUER_URL}/token`);
        // Sin identificarse no se sabe quién está en el padrón.
        assert.equal((await app.request('/api/public/issuer/residents')).status, 404);
    });

    it('expires when a day starts in Spain, also across the clock change', () => {
        assert.equal(expiryOf(20261226).toISOString(), '2027-03-25T23:00:00.000Z');
        assert.equal(expiryOf(20270101).toISOString(), '2027-03-31T22:00:00.000Z');
    });
});

describe('the wallet', () => {
    // La cartera de verdad contra el emisor, sin red: /.well-known, como lo redirige web/next.config.ts.
    type Change = (body: unknown, path: string) => unknown;
    const connect = (t: TestContext, change: Change = (body) => body) =>
        t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
            const path = new URL(url).pathname
                .replace(/^\/\.well-known\/([\w-]+)\/comun\/api\/public\/issuer$/, '/comun/api/public/issuer/$1')
                .replace('/comun', '');
            const response = await app.request(path, init);
            return Response.json(change(await response.json(), path), { status: response.status });
        });

    it('gets the certificate of an offer', async (t) => {
        connect(t);
        const { offer } = (await ask('X0000000T')).body;
        const credential = await claimForWallet(ISSUER_URL, readOffer(offer, ISSUER_URL)!, wallet.seed);
        assert.equal(credential.fields[0].value, 'Omar Benali');
        assert.equal(documentIdOf(credential.csv), saved[0].documentId);
    });

    it('uses another key for each certificate, that it can work out again', async (t) => {
        connect(t);
        const keyOf = ({ fields }: Credential) => fields.find(({ key }) => key === 'holder_key')!.value;
        const [a, b] = [
            await claimForWallet(ISSUER_URL, await offerTo('99999999R'), wallet.seed),
            await claimForWallet(ISSUER_URL, await offerTo('99999999R'), wallet.seed),
        ];
        assert.notEqual(keyOf(a), keyOf(b));
        for (const [i, credential] of [a, b].entries()) {
            const { publicKey } = certificateKeys(wallet.seed, saved[i].holder!.nonce);
            assert.equal(fingerprintOf(publicKey), keyOf(credential));
        }
    });

    it('does not keep one that is altered or for another wallet', async (t) => {
        const altered =
            (change: (credential: Credential) => void): Change =>
            (body, path) => {
                const { credentials } = body as { credentials?: { credential: Credential }[] };
                if (path.endsWith('/credential')) change(credentials![0].credential);
                return body;
            };
        const changes = [
            altered(({ fields }) => (fields[6].value = 'ab'.repeat(32))),
            altered(({ fields }) => void fields.pop()),
            altered(({ fields }) => void fields.reverse()),
            altered((credential) => (credential.csv = 'nope')),
        ];
        for (const change of changes) {
            const mock = connect(t, change);
            await assert.rejects(
                claimForWallet(ISSUER_URL, await offerTo('99999999R'), wallet.seed),
                /not for this wallet/,
            );
            mock.mock.restore();
        }
    });

    it('sends nothing outside its issuer', async (t) => {
        connect(t, (body, path) =>
            path.endsWith('/oauth-authorization-server')
                ? { ...(body as object), token_endpoint: 'https://other.example.org/token' }
                : body,
        );
        await assert.rejects(claimForWallet(ISSUER_URL, await offerTo('99999999R'), wallet.seed), /not of this issuer/);

        const { offer } = (await ask('99999999R')).body;
        const strange = [
            { ...offer, credential_issuer: `${ISSUER_URL}/other` },
            { ...offer, credential_configuration_ids: ['other'] },
            { ...offer, grants: {} },
            null,
            'offer',
        ];
        for (const value of strange) assert.equal(readOffer(value, ISSUER_URL), null);
    });
});

describe('registering', () => {
    const register = () => new RegisterCertificatesHandler(deps).execute();

    it('takes them together, in an order that says nothing, and with nothing personal', async () => {
        await issueTo('99999999R');
        await issueTo('X0000000T');
        await issueTo('00000000T');
        await register();
        await register();

        assert.equal(batches, 1);
        assert.deepEqual([...onChain.keys()], saved.map(({ documentId }) => documentId).sort());
        assert.ok(saved.every(({ registeredAt }) => registeredAt));
        for (const { documentId, capturedOn, expiresAt, root } of saved) {
            assert.deepEqual(onChain.get(documentId), { capturedOn, expiresAt, root });
        }
    });

    it('carries on where it stopped, without registering twice', async () => {
        await issueTo();
        for (const moment of ['before', 'after'] as const) {
            chainFails = moment;
            await assert.rejects(register());
            assert.equal(saved[0].registeredAt, null);
        }
        chainFails = null;
        await register();
        assert.ok(saved[0].registeredAt);
        assert.equal(batches, 1);
    });

    it('signs again if the key changed, and leaves out what expired', async () => {
        await issueTo();
        await issueTo();
        saved[1].expiresAt = new Date(0);
        custody.push(generateKeyPair());
        organism = { ...organism, keys: [keyOf(custody[1])] };
        await register();

        assert.ok(verify(saved[0].signature, saved[0].root, custody[1].publicKey, ROOT_CONTEXT));
        assert.equal(onChain.size, 1);
        assert.equal(saved[1].registeredAt, null);
    });
});

describe('checking a certificate', () => {
    const disclosure = async (documentId: string, access: unknown, client = '10.0.0.1') => {
        const response = await app.request(`/api/public/certificates/${documentId}/disclosure`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': client },
            body: JSON.stringify({ access }),
        });
        return { status: response.status, body: await response.json() };
    };
    const residence = (documentId: string, access: string) =>
        app.request(`/api/public/certificates/${documentId}/residence`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ access }),
        });
    const accessFor = async (idNumber: string, csv: string) => accessOf(await dniCode(idNumber, csv));

    it('gives only the municipality and the code to who knows the CSV and the DNI or NIE', async () => {
        const { csv } = await issueTo('X0000000T');
        const { status, body } = await disclosure(documentIdOf(csv), await accessFor('X0000000T', csv));
        assert.equal(status, 200);

        const [{ root, signature }] = saved;
        assert.deepEqual(Object.keys(body), ['disclosures', 'signature']);
        assert.equal(body.signature, Buffer.from(signature).toString('base64'));
        assert.deepEqual(
            body.disclosures.map(({ key, value }: { key: string; value: string }) => [key, value]),
            [
                ['municipality', 'Madrid'],
                ['dni_code', await dniCode('X0000000T', csv)],
            ],
        );
        const bytes = (text: string) => new Uint8Array(Buffer.from(text, 'base64'));
        for (const { salt, path, ...item } of body.disclosures) {
            assert.deepEqual(rootFromDisclosure({ ...item, salt: bytes(salt), path: path.map(bytes) }), root);
        }
        for (const secret of ['Omar', 'Alcal', csv, 'X0000000T']) assert.ok(!JSON.stringify(body).includes(secret));
    });

    it('answers the same to a wrong DNI and to an unknown document', async () => {
        const { csv } = await issueTo();
        const wrong = await disclosure(documentIdOf(csv), await accessFor('00000000T', csv));
        assert.equal(wrong.status, 404);
        assert.deepEqual(await disclosure('0'.repeat(30), await accessFor('99999999R', csv)), wrong);
    });

    it('stops who keeps guessing, and nobody else', async (t) => {
        const { csv } = await issueTo();
        const [id, good, bad] = [documentIdOf(csv), await accessFor('99999999R', csv), '0'.repeat(64)];
        t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
        const attempts = async (access: string, times: number) => {
            for (let i = 0; i < times; i++) await disclosure(id, access);
        };
        await attempts(good, 40);
        await attempts(bad, 29);
        assert.equal((await disclosure(id, good)).status, 200);
        await attempts(bad, 1);
        assert.equal((await disclosure(id, good)).status, 429);
        assert.equal((await disclosure(id, good, '10.0.0.2')).status, 200);
        t.mock.timers.tick(3_600_000);
        assert.equal((await disclosure(id, good)).status, 200);
    });

    it('rejects a request without a well-formed access', async () => {
        const { csv } = await issueTo();
        for (const access of [undefined, '', 'nope', ['a'], 'A'.repeat(64)]) {
            assert.equal((await disclosure(documentIdOf(csv), access)).status, 400);
        }
    });

    it('proves more than three years once, and gives the same proof to everyone', async () => {
        const { csv } = await issueTo();
        const [id, access] = [documentIdOf(csv), await accessFor('99999999R', csv)];
        const answers = await Promise.all([residence(id, access), residence(id, access)]);
        assert.deepEqual(
            answers.map(({ status }) => status),
            [202, 202],
        );
        await settled();

        const proof = await residence(id, access);
        assert.equal(proof.status, 200);
        assert.equal(proof.headers.get('cache-control'), 'no-store');
        assert.deepEqual(new Uint8Array(await proof.arrayBuffer()), new Uint8Array([1, 2, 3]));
        assert.equal((await residence(id, access)).status, 200);
        assert.equal(proven.length, 1);
        assert.equal(new TextDecoder().decode(proven[0].slice(0, 8)), '20210315');
    });

    it('does not prove less than three years, nor answers to a wrong DNI', async () => {
        const { csv } = await issueTo('X0000000T');
        const id = documentIdOf(csv);
        assert.equal((await residence(id, await accessFor('X0000000T', csv))).status, 204);
        assert.equal((await residence(id, await accessFor('99999999R', csv))).status, 404);
        assert.equal(proven.length, 0);
    });

    it('tells that the proof failed, and tries again if asked', async () => {
        const { csv } = await issueTo();
        const [id, access] = [documentIdOf(csv), await accessFor('99999999R', csv)];
        proverFails = true;
        assert.equal((await residence(id, access)).status, 202);
        await settled();
        assert.equal((await residence(id, access)).status, 503);
        proverFails = false;
        assert.equal((await residence(id, access)).status, 202);
        await settled();
        assert.equal((await residence(id, access)).status, 200);
    });

    it('is unavailable without a prover', async () => {
        const { csv } = await issueTo();
        app = start(deps, null);
        assert.equal((await residence(documentIdOf(csv), await accessFor('99999999R', csv))).status, 503);
    });
});
