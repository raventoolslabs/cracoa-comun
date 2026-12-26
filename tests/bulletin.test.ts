import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { beforeEach, describe, it } from 'node:test';
import { pendingAnchors } from '@comun/core/anchor';
import { documentIdOf, parseCsv } from '@comun/core/csv';
import { DOCUMENT_CONTEXT, generateKeyPair, type KeyPair, verify } from '@comun/core/pqc';
import { readAnnouncement } from '@comun/core/trust';
import { fingerprintOf } from '@comun/core/x509';
import { createMiddleware } from 'hono/factory';
import { type AppDeps, createApp } from '../src/api/http/hono-app.js';
import type { AnnouncementRepository } from '../src/app/ports/announcement.repository.js';
import type { Chain } from '../src/app/ports/chain.port.js';
import type { KeyStore } from '../src/app/ports/key-store.port.js';
import type { Timestamper } from '../src/app/ports/timestamper.port.js';
import { ConfirmAnchorsHandler } from '../src/app/use-cases/bulletin/confirm-anchors.handler.js';
import { PublishAnnouncementsHandler } from '../src/app/use-cases/bulletin/publish-announcements.handler.js';
import { type Announcement, type AuthorityChange, changeContent, dayOf } from '../src/domain/entities/announcement.js';
import { PdfAnnouncementPrinter } from '../src/infrastructure/pdf/announcement.printer.js';

const PUBLIC_URL = 'https://comun.example.org';
const SINCE = new Date('2027-01-14T10:00:00Z');
const NAME = 'Entidad Certificadora Dos (simulada)';
const accepted: AuthorityChange = { type: 'accepted', name: NAME, since: SINCE, fingerprint: 'ab'.repeat(32) };
const sha256 = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

// Lo que contesta un calendario: añade un byte, resume y promete sellarlo o dice en qué bloque está.
const attestation = (tag: string, payload: Buffer) =>
    Buffer.concat([Buffer.from(`00${tag}`, 'hex'), Buffer.from([payload.length]), payload]);
const uri = Buffer.from('https://alice.btc.calendar.opentimestamps.org');
const PENDING = Buffer.concat([
    Buffer.from('f001aa08', 'hex'),
    attestation('83dfe30d2ef90c8e', Buffer.concat([Buffer.from([uri.length]), uri])),
]);
const IN_BLOCK_5 = Buffer.concat([Buffer.from('08', 'hex'), attestation('0588960d73d71901', Buffer.from([5]))]);

let saved: Announcement[];
let changes: (AuthorityChange | Error | null)[];
let onChain: Map<string, { pdfHash: string; url: string }>;
let custody: KeyPair[];
let chainFails: string | null;
let submitted: number;
const holders = ['Registro', 'Boletín', 'Entidad Certificadora Uno'].map((name, i) => ({
    code: `PRB00000${i + 1}`,
    name: `${name} (simulado)`,
    ...generateKeyPair(),
}));

const announcements: AnnouncementRepository = {
    list: async () => saved.toReversed(),
    find: async (organization, id) =>
        saved.find((item) => item.organization === organization && item.documentId === id) ?? null,
    sources: async () => new Set(saved.map(({ source }) => source)),
    nextNumber: async () => saved.length + 1,
    unfinished: async () =>
        saved.filter((item) => !item.registeredAt || !item.blockHeader).map((item) => ({ ...item })),
    create: async (item) => void saved.push(item),
    complete: async ({ documentId }, done) =>
        void Object.assign(
            saved.find((item) => item.documentId === documentId)!,
            done,
        ),
};
const chain = {
    genesis: async () => ({ startedAt: SINCE, holders }),
    proposalCount: async () => changes.length,
    confirmedChange: async (id: number) => {
        const change = changes[id];
        if (change instanceof Error) throw change;
        return change;
    },
    bulletin: async () => holders[1],
    registeredAt: async (id: string) => (onChain.has(id) ? SINCE : null),
    registerAnnouncement: async ({ csv, pdfHash, url }: Parameters<Chain['registerAnnouncement']>[0]) => {
        if (chainFails === 'before') throw new Error('chain down');
        assert.ok(!onChain.has(documentIdOf(csv)), 'registered twice');
        onChain.set(documentIdOf(csv), { pdfHash: Buffer.from(pdfHash).toString('hex'), url });
        if (chainFails === 'after') throw new Error('timeout');
    },
} as unknown as Chain;
const keys = {
    keyPair: async (publicKey: Uint8Array) =>
        custody.find((pair) => Buffer.from(pair.publicKey).equals(publicKey)) ?? null,
} as KeyStore;
const timestamper: Timestamper = {
    submit: async () => {
        submitted++;
        return [new Uint8Array(PENDING)];
    },
    upgrade: async () => null,
    blockHeader: async () => new Uint8Array(80),
};
const publisher = () =>
    new PublishAnnouncementsHandler({
        organization: 'org-1',
        announcements,
        chain,
        keys,
        printer: new PdfAnnouncementPrinter(PUBLIC_URL),
        timestamper,
        urlOf: (id) => `${PUBLIC_URL}/${id}`,
    });

beforeEach(() => {
    [saved, changes, onChain, custody] = [[], [accepted], new Map(), holders];
    [chainFails, submitted] = [null, 0];
});

describe('publishing', () => {
    it('announces the start and each confirmed change once, signed, registered and stamped', async () => {
        changes = [accepted, null, { type: 'removed', name: NAME, since: SINCE }];
        await Promise.all([publisher()].flatMap((handler) => [handler.execute(), handler.execute()]));
        await publisher().execute();

        assert.deepEqual(
            saved.map(({ number, source, title }) => [number, source, title]),
            [
                [1, 'genesis', 'Puesta en marcha del registro'],
                [2, 'proposal:0', 'Alta de la Entidad Certificadora Dos'],
                [3, 'proposal:2', 'Baja de la Entidad Certificadora Dos'],
            ],
        );
        assert.deepEqual(
            saved[0].fingerprints.map(({ value }) => value),
            holders.map(({ publicKey }) => fingerprintOf(publicKey)),
        );
        assert.equal(submitted, 1);
        for (const { csv, documentId, pdf, signature, registeredAt, proof } of saved) {
            assert.equal(documentIdOf(parseCsv(csv)!), documentId);
            assert.ok(verify(signature!, pdf, holders[1].publicKey, DOCUMENT_CONTEXT));
            assert.deepEqual(onChain.get(documentId), { pdfHash: sha256(pdf), url: `${PUBLIC_URL}/${documentId}` });
            assert.ok(registeredAt);
            assert.equal(pendingAnchors(proof!).length, 1);
            // Lo que enseña el verificador sale del propio PDF.
            assert.equal(readAnnouncement(pdf)?.csv, csv);
        }
    });

    it('carries on where it stopped, without registering twice', async () => {
        for (const moment of ['before', 'after']) {
            chainFails = moment;
            await assert.rejects(publisher().execute(), AggregateError);
        }
        // El sello no espera a la red.
        assert.ok(saved.every(({ proof, registeredAt }) => proof && !registeredAt));

        chainFails = null;
        await publisher().execute();
        assert.equal(saved.length, 2);
        assert.ok(saved.every(({ registeredAt }) => registeredAt));
        assert.equal(submitted, 1);
    });

    it('does not let a broken change stop the others', async () => {
        changes = [new Error('unreadable'), accepted];
        await assert.rejects(publisher().execute(), AggregateError);
        assert.deepEqual(
            saved.map(({ source }) => source),
            ['genesis', 'proposal:1'],
        );
        assert.equal(onChain.size, 2);
    });

    it('publishes nothing if the network started with keys that are not ours', async () => {
        custody = holders.slice(0, 2);
        await assert.rejects(publisher().execute(), AggregateError);
        assert.equal(saved.length, 0);
    });
});

describe('confirming the timestamp', () => {
    const confirm = (overrides: Partial<Timestamper>) =>
        new ConfirmAnchorsHandler('org-1', announcements, { ...timestamper, ...overrides }).execute();

    it('waits for Bitcoin and does not believe a header without its work', async () => {
        await publisher().execute();
        const before = saved.map(({ proof }) => proof);

        await confirm({});
        await assert.rejects(confirm({ upgrade: async () => new Uint8Array(IN_BLOCK_5) }), (error: AggregateError) => {
            assert.match(error.errors[0].message, /Block 5 does not confirm/);
            return true;
        });
        assert.deepEqual(
            saved.map(({ proof }) => proof),
            before,
        );
        assert.ok(saved.every(({ anchoredAt, blockHeader }) => !anchoredAt && !blockHeader));
    });
});

describe('content', () => {
    it('uses the day in Spain', () => assert.equal(dayOf(new Date('2026-12-31T23:30:00Z')), 20270101));

    it('only talks about the previous key if it was replaced', () => {
        const change = { type: 'key-changed', name: NAME, since: SINCE, fingerprint: 'aa' } as const;
        assert.equal(changeContent({ ...change, previous: 'bb' }).fingerprints.length, 2);
        assert.doesNotMatch(JSON.stringify(changeContent({ ...change, previous: null })), /anterior/);
    });
});

describe('public bulletin', () => {
    const app = createApp({
        announcements,
        chain: {} as Chain,
        adminOrganization: 'org-1',
        mcpAuth: createMiddleware(async () => {}),
    } as AppDeps);

    it('is read without the chain, and gives what is needed to check each document', async () => {
        await publisher().execute();
        const [, { documentId, csv, pdf, signature }] = saved;

        const { announcements: list } = await (await app.request('/api/public/announcements')).json();
        assert.equal(list.length, 2);
        assert.deepEqual(list[0], {
            documentId,
            csv,
            number: `2/${Math.floor(saved[1].capturedOn / 10_000)}`,
            publishedOn: new Date().toLocaleDateString('sv', { timeZone: 'Europe/Madrid' }),
            title: 'Alta de la Entidad Certificadora Dos',
            summary: 'El registrador la acepta para certificar organismos.',
            anchoredAt: null,
        });

        const detail = await (await app.request(`/api/public/announcements/${documentId}`)).json();
        assert.equal(detail.signature, Buffer.from(signature!).toString('base64'));

        const file = await app.request(`/api/public/announcements/${documentId}/pdf`);
        assert.equal(file.headers.get('content-type'), 'application/pdf');
        assert.equal(sha256(new Uint8Array(await file.arrayBuffer())), sha256(pdf));

        assert.equal((await app.request('/api/public/announcements/nope')).status, 404);
        assert.equal((await app.request('/api/public/announcements/nope/pdf')).status, 404);
    });
});
