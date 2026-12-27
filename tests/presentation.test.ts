import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { documentIdOf, generateCsv } from '@comun/core/csv';
import { holderAccessOf, rootFromDisclosure } from '@comun/core/disclosure';
import { certificateKeys, createProof, linkIdOf, readPresentation } from '@comun/core/issuance';
import { fingerprintOf } from '@comun/core/x509';
import { createMiddleware } from 'hono/factory';
import { prove, readRequest } from '../extension/src/presentation.js';
import { type AppDeps, createApp } from '../src/api/http/hono-app.js';
import type { CertificateRepository } from '../src/app/ports/certificate.repository.js';
import type { PresentationDeps } from '../src/app/use-cases/presentation/presentation.js';
import { type Certificate, newCertificate } from '../src/domain/entities/certificate.js';
import { MemoryOneTimeStore } from '../src/infrastructure/memory/one-time-store.js';

const ISSUER_URL = 'https://comun.example.org/comun/api/public/issuer';
const ANA = {
    idNumber: '99999999R',
    name: 'Ana García López',
    address: 'Calle Mayor 1',
    registeredSince: '20210315',
    household: 2,
};
const seed = crypto.getRandomValues(new Uint8Array(32));
const [csv, nonce, holderNonce] = [generateCsv(), 'ab'.repeat(32), 'nonce-de-la-emision'];
const [id, document] = [linkIdOf(nonce), documentIdOf(csv)];

const certificate: Certificate = {
    ...(await newCertificate(ANA, {
        csv,
        holder: { publicKey: certificateKeys(seed, holderNonce).publicKey, nonce: holderNonce },
        now: new Date(),
        organization: 'org-1',
        organism: 'PRB000009',
    })),
    signature: new Uint8Array([1, 2, 3]),
};
let saved: Certificate;
let app: ReturnType<typeof createApp>;

const start = (presentation: PresentationDeps | null) =>
    createApp({ presentation, mcpAuth: createMiddleware(async () => {}) } as unknown as AppDeps);

beforeEach(() => {
    saved = certificate;
    app = start({
        organization: 'org-1',
        issuerUrl: ISSUER_URL,
        certificates: {
            find: async (organization: string, documentId: string) =>
                organization === 'org-1' && documentId === saved.documentId ? saved : null,
        } as unknown as CertificateRepository,
        links: new MemoryOneTimeStore(600),
        answers: new MemoryOneTimeStore(600),
    });
});

const call = async (path: string, body?: unknown) => {
    const response = await app.request(`/api/public/presentations${path}`, {
        ...(body !== undefined && {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        }),
    });
    assert.equal(response.headers.get('cache-control'), 'no-store', path);
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
};
const open = async () => assert.equal((await call('', { id })).status, 201);
const answer = (proof: string, link = id) => call(`/${link}`, { proof });
const proofWith = (over = {}, from = seed) => prove(ISSUER_URL, { document, holderNonce, nonce, ...over }, from);

describe('presenting a certificate', () => {
    it('gives the municipality to who asked, and nothing that says who it is', async () => {
        await open();
        assert.deepEqual(await call(`/${id}`), { status: 204, body: null });
        assert.equal((await answer(proofWith())).status, 204);

        const { status, body } = await call(`/${id}`);
        assert.equal(status, 200);
        assert.deepEqual(Object.keys(body), ['disclosures', 'signature', 'proof']);
        const holder = readPresentation(body.proof, ISSUER_URL)!;
        assert.deepEqual([holder.nonce, holder.document], [nonce, document]);
        assert.deepEqual(
            body.disclosures.map(({ key, value }: { key: string; value: string }) => [key, value]),
            [
                ['municipality', 'Madrid'],
                ['holder_key', fingerprintOf(holder.publicKey)],
            ],
        );
        const bytes = (text: string) => new Uint8Array(Buffer.from(text, 'base64'));
        for (const { salt, path, ...item } of body.disclosures) {
            assert.deepEqual(rootFromDisclosure({ ...item, salt: bytes(salt), path: path.map(bytes) }), saved.root);
        }
        const [, payload] = body.proof.split('.');
        const seen = JSON.stringify(body) + Buffer.from(payload, 'base64url').toString();
        const code = saved.fields.find(({ key }) => key === 'dni_code')!.value!;
        for (const secret of ['Ana', 'Mayor', ANA.idNumber, csv, holderNonce, code]) assert.ok(!seen.includes(secret));
    });

    it('accepts one answer for each link, and does not open it again', async () => {
        await open();
        const answers = await Promise.all([answer(proofWith()), answer(proofWith())]);
        assert.deepEqual(answers.map(({ status }) => status).sort(), [204, 410]);
        assert.equal((await answer(proofWith())).status, 410);
        assert.equal((await call('', { id })).status, 400);
    });

    it('rejects an answer to another challenge, for another use or from another wallet', async () => {
        await open();
        const keys = certificateKeys(seed, holderNonce);
        for (const proof of [
            proofWith({ nonce: 'cd'.repeat(32) }),
            prove('https://other.example.org', { document, holderNonce, nonce }, seed),
            createProof(keys, { issuer: ISSUER_URL, nonce }),
            'nope',
        ]) {
            assert.equal((await answer(proof)).status, 400);
        }
        for (const proof of [
            proofWith({}, new Uint8Array(32)),
            proofWith({ holderNonce: 'otro' }),
            proofWith({ document: '0'.repeat(30) }),
        ]) {
            assert.equal((await answer(proof)).status, 404);
        }
        // Y el enlace sigue esperando.
        assert.equal((await answer(proofWith())).status, 204);
    });

    it('stops at ten minutes, and does not know a link that nobody opened', async (t) => {
        assert.equal((await answer(proofWith())).status, 410);
        assert.equal((await call(`/${id}`)).status, 410);
        t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
        await open();
        t.mock.timers.tick(599_000);
        assert.equal((await call(`/${id}`)).status, 204);
        t.mock.timers.tick(1_000);
        assert.equal((await answer(proofWith())).status, 410);
        assert.equal((await call(`/${id}`)).status, 410);
    });

    it('gives the nonce of a certificate only to who knows its CSV', async () => {
        const ask = (over = {}) => call('/holder-nonce', { document, access: holderAccessOf(csv), ...over });
        assert.deepEqual(await ask(), { status: 200, body: { nonce: holderNonce } });
        const unknown = await ask({ document: '0'.repeat(30) });
        assert.equal(unknown.status, 404);
        assert.deepEqual(await ask({ access: holderAccessOf(generateCsv()) }), unknown);
        // Uno de los antiguos no se distingue de uno que no existe.
        saved = { ...certificate, holder: null };
        assert.deepEqual(await ask(), unknown);
        assert.equal((await ask({ access: 'nope' })).status, 400);
    });

    it('is unavailable without a public address', async () => {
        app = start(null);
        assert.equal((await call('', { id })).status, 503);
    });
});

describe('what the page asks the wallet', () => {
    it('is only a well-formed request', () => {
        const request = { document, holderNonce, nonce };
        assert.deepEqual(readRequest({ ...request, other: 1 }), request);
        for (const value of [
            null,
            'x',
            {},
            { ...request, document: 'x' },
            { ...request, nonce: 1 },
            { ...request, holderNonce: 'x'.repeat(101) },
        ]) {
            assert.equal(readRequest(value), null);
        }
    });
});
