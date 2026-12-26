import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import { generateCsv } from '../src/csv.js';
import { AUTHORITY_CONTEXT, DOCUMENT_CONTEXT, generateKeyPair, ROOT_CONTEXT, sign } from '../src/pqc.js';
import {
    type AnnouncementEvidence,
    announcementDate,
    announcementXmp,
    checkAnnouncement,
    type PrintedAnnouncement,
    readAnnouncement,
    type RegisteredKey,
    trustedOrganismKey,
} from '../src/trust.js';
import { issueCertificate } from '../src/x509.js';

const START = 1_800_000_000n;
const hex = (bytes: Uint8Array) => `0x${Buffer.from(bytes).toString('hex')}` as const;
const holder = (code: string) => ({ code, name: `${code} (simulado)`, ...generateKeyPair() });
const [registrar, bulletin, authority, stranger] = ['PRB000001', 'PRB000002', 'PRB000003', 'PRB000009'].map(holder);
type Holder = typeof registrar;

const certify = (subject: Holder, issuer: Holder, isAuthority = false) =>
    issueCertificate({
        subject,
        publicKey: subject.publicKey,
        issuer,
        notBefore: new Date(Number(START) * 1000),
        notAfter: new Date(Number(START) * 1000 + 1e11),
        isAuthority,
    });
const key = (certificate: Uint8Array, over: Partial<RegisteredKey> = {}): RegisteredKey => ({
    certificate: hex(certificate),
    endorsement: '0x',
    validFrom: START,
    validUntil: 0n,
    ...over,
});
const endorsed = (certificate: Uint8Array, by: Holder, over: Partial<RegisteredKey> = {}) =>
    key(certificate, { endorsement: hex(sign(certificate, by.secretKey, { context: AUTHORITY_CONTEXT })), ...over });

const csv = generateCsv();
const pdf = new TextEncoder().encode('%PDF un anuncio');
const signed = (by: Holder, context = DOCUMENT_CONTEXT) => sign(pdf, by.secretKey, { context });
const evidence: AnnouncementEvidence = {
    csv,
    pdf,
    signature: signed(bulletin),
    proof: null,
    blockHeader: null,
    document: { csv, contentHash: hex(createHash('sha256').update(pdf).digest()), registeredAt: START + 100n },
    organism: { code: bulletin.code, keys: [key(certify(bulletin, authority))] },
    authority: { code: authority.code, keys: [endorsed(certify(authority, authority, true), registrar)] },
    registrar: { code: registrar.code, keys: [key(certify(registrar, authority))] },
};
const check = (over: Partial<AnnouncementEvidence>) => checkAnnouncement({ ...evidence, ...over });

describe('checkAnnouncement', () => {
    it('accepts a document signed by a certified organism', () => assert.equal(check({}), null));

    it('rejects another document or another code', () => {
        assert.equal(check({ pdf: pdf.map((byte, i) => (i === 5 ? byte ^ 1 : byte)) }), 'content');
        assert.equal(check({ csv: generateCsv() }), 'content');
    });

    it('rejects a missing signature, one from someone else and one made for another use', () => {
        for (const signature of [null, signed(authority), signed(bulletin, ROOT_CONTEXT)]) {
            assert.equal(check({ signature }), 'signature');
        }
    });

    it('rejects an organism without a certificate from an accepted authority', () => {
        const keys = [key(certify(bulletin, stranger))];
        assert.equal(check({ organism: { ...evidence.organism, keys } }), 'issuer');
        // La firma de la entidad, pero la inscripción no es del registrador.
        const authorityKeys = [endorsed(certify(authority, authority, true), stranger)];
        assert.equal(check({ authority: { ...evidence.authority, keys: authorityKeys } }), 'issuer');
        // Un certificado bueno, pero de otro organismo.
        assert.equal(check({ organism: { ...evidence.organism, code: 'PRB000010' } }), 'issuer');
        // Un certificado corriente no sirve para certificar.
        const notAuthority = [endorsed(certify(authority, authority), registrar)];
        assert.equal(check({ authority: { ...evidence.authority, keys: notAuthority } }), 'issuer');
    });

    it('uses the key in force when it was registered', () => {
        const next = holder(bulletin.code);
        const [old] = evidence.organism.keys;
        const rotated = (at: bigint) => [
            { ...old, validUntil: START + at },
            key(certify(next, authority), { validFrom: START + at }),
        ];
        const organism = (at: bigint) => ({ ...evidence.organism, keys: rotated(at) });

        assert.equal(check({ organism: organism(200n) }), null);
        // Dada de baja antes de emitirlo: ya no vale la suya, sino la siguiente.
        assert.equal(check({ organism: organism(50n) }), 'signature');
        assert.equal(check({ organism: organism(50n), signature: signed(next) }), null);
        assert.equal(
            check({ organism: { ...evidence.organism, keys: [{ ...old, validUntil: START + 100n }] } }),
            'issuer',
        );
    });

    it('keeps trusting what an authority certified before its key was closed', () => {
        const [accepted] = evidence.authority.keys;
        const closed = (validUntil: bigint) => ({ ...evidence.authority, keys: [{ ...accepted, validUntil }] });
        assert.equal(check({ authority: closed(START + 1n) }), null);
        assert.equal(check({ authority: closed(START) }), 'issuer');
    });

    it('does not break with unreadable certificates', () => {
        const broken = { ...evidence.organism, keys: [key(new Uint8Array([1, 2, 3]))] };
        assert.equal(trustedOrganismKey(broken, evidence.authority, evidence.registrar, START), null);
    });

    it('has no date until the timestamp is confirmed', () => assert.equal(announcementDate(evidence), null));
});

describe('announcement inside its PDF', () => {
    const announcement: PrintedAnnouncement = {
        number: '2/2027',
        publishedOn: '2027-01-12',
        title: 'Alta de «Ñandú» </comun:announcement> & Cía 😀',
        body: 'Línea\n"dos"',
        fingerprints: [{ label: 'Huella', value: 'ab'.repeat(32) }],
        csv,
        publicUrl: 'https://comun.example.org',
    };
    const embed = (...parts: string[]) => new TextEncoder().encode(`%PDF\n€${parts.join('\n')}\n%%EOF`);

    it('comes back as it was written', () => {
        assert.deepEqual(readAnnouncement(embed(announcementXmp(announcement))), announcement);
    });

    it('is ignored if it is missing, repeated or broken', () => {
        const xmp = announcementXmp(announcement);
        for (const pdf of [embed(), embed(xmp, xmp), embed('<comun:announcement>{</comun:announcement>')]) {
            assert.equal(readAnnouncement(pdf), null);
        }
    });
});
