import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { DetachedTimestampFile, makeBitcoin, makePending, OpAppend, OpSHA256, Timestamp } from '@otskit/core';
import { anchorDigest, anchorHeight, createBatch, pendingAnchors, upgradeProof, verifyAnchor } from '../src/anchor.js';

const vector = JSON.parse(readFileSync(new URL('./vectors/anchor.json', import.meta.url), 'utf8')) as {
    height: number;
    header: string;
    digest: string;
    proof: string;
};
const bytes = (hex: string) => new Uint8Array(Buffer.from(hex, 'hex'));
const [header, digest, proof] = [bytes(vector.header), bytes(vector.digest), bytes(vector.proof)];
const flip = (value: Uint8Array, index: number) => value.map((byte, i) => (i === index ? byte ^ 1 : byte));

const CALENDAR = 'https://alice.btc.calendar.opentimestamps.org';
/** Lo que contesta un calendario: añade algo suyo y promete sellarlo. */
const pendingReply = (root: Uint8Array) => {
    const stamp = new Timestamp(root);
    stamp
        .add(new OpAppend(bytes('aa')))
        .add(new OpSHA256())
        .addAttestation(makePending(CALENDAR));
    return stamp.serializeToBytes();
};

describe('anchor of a document', () => {
    it('depends on the document and on its content', () => {
        const id = '8K19KC00DNR03B4ARX0073420BJ5RQ';
        const hash = new Uint8Array(32).fill(7);
        const expected = createHash('sha256').update('cracoa-comun:anchor:v1:').update(id).update(hash).digest('hex');
        assert.equal(Buffer.from(anchorDigest(id, hash)).toString('hex'), expected);
        assert.notDeepEqual(anchorDigest(id, hash), anchorDigest(id, flip(hash, 0)));
        assert.throws(() => anchorDigest(id, hash.slice(1)));
    });
});

describe('verifyAnchor, with a real Bitcoin block', () => {
    it('gives the date', () => {
        assert.equal(verifyAnchor(proof, header, digest)?.toISOString().slice(0, 10), '2026-12-25');
        assert.equal(anchorHeight(proof), vector.height);
    });

    it('rejects another document, a changed proof and a changed header', () => {
        assert.equal(verifyAnchor(proof, header, flip(digest, 0)), null);
        // Cualquier byte de la prueba: del documento, del camino o del formato. La altura del final no se comprueba.
        const end = proof.length - 4;
        for (let i = 0; i < end; i++) assert.equal(verifyAnchor(flip(proof, i), header, digest), null, `byte ${i}`);
        for (let i = 0; i < 80; i++) assert.equal(verifyAnchor(proof, flip(header, i), digest), null, `header ${i}`);
        assert.equal(verifyAnchor(proof, header.slice(1), digest), null);
        assert.equal(verifyAnchor(new Uint8Array(), header, digest), null);
    });

    it('rejects a header without the work of Bitcoin', () => {
        // Su raíz es la del documento, pero nadie la ha minado.
        const forged = new Uint8Array(80);
        forged.set(digest, 36);
        const file = DetachedTimestampFile.fromHash(new OpSHA256(), digest);
        file.timestamp.addAttestation(makeBitcoin(vector.height));
        assert.equal(verifyAnchor(file.serializeToBytes(), forged, digest), null);
    });
});

describe('batch', () => {
    const digests = Array.from({ length: 5 }, () => new Uint8Array(randomBytes(32)));

    it('gives each document its own proof from a single hash', () => {
        const batch = createBatch(digests);
        const proofs = batch.seal([pendingReply(batch.root)]);

        assert.equal(proofs.length, digests.length);
        proofs.forEach((ots, i) => {
            assert.deepEqual(DetachedTimestampFile.deserialize(ots).fileDigest(), digests[i]);
            assert.equal(anchorHeight(ots), null);
            assert.equal(verifyAnchor(ots, header, digests[i]), null);
        });
        // Todos esperan lo mismo: basta con preguntar una vez por lote.
        assert.equal(
            new Set(proofs.map((ots) => Buffer.from(pendingAnchors(ots)[0].commitment).toString('hex'))).size,
            1,
        );
    });

    it('completes a proof when the calendar reaches Bitcoin', () => {
        const batch = createBatch(digests);
        const [ots] = batch.seal([pendingReply(batch.root)]);
        const [pending] = pendingAnchors(ots);
        assert.equal(pending.calendar, CALENDAR);

        const reply = new Timestamp(pending.commitment);
        reply.add(new OpSHA256()).addAttestation(makeBitcoin(900_000));
        const upgraded = upgradeProof(ots, pending, reply.serializeToBytes());
        assert.equal(anchorHeight(upgraded), 900_000);
        assert.deepEqual(pendingAnchors(upgraded), []);
        assert.throws(() => upgradeProof(ots, { ...pending, commitment: digests[1] }, reply.serializeToBytes()));
    });

    it('survives a calendar that answers nonsense, but not all of them', () => {
        const batch = createBatch(digests.slice(0, 1));
        const garbage = new TextEncoder().encode('internal error');
        assert.throws(() => createBatch(digests).seal([garbage]), /No calendar/);
        assert.equal(pendingAnchors(batch.seal([garbage, pendingReply(batch.root)])[0]).length, 1);
    });
});
