import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { type PdfSignature, readPdfSignature, signPdf } from '@comun/core/pdf-signature';
import { AUTHORITY_CONTEXT, generateKeyPair, sign } from '@comun/core/pqc';
import { signingEntry } from '@comun/core/signing';
import { createTimestamp } from '@comun/core/timestamp';
import { checkSignature, type KeyOwner, type SignatureEvidence } from '@comun/core/trust';
import { issueCertificate, toPem } from '@comun/core/x509';
import PDFDocument from 'pdfkit';
import { inspectPdf, preparePdf } from '../extension/src/pdf.js';

const START = new Date('2027-01-12T00:00:00Z');
const END = new Date('2028-01-12T00:00:00Z');
const NOW = new Date('2027-06-15T10:30:15Z');
const ANA = { idNumber: '99999999R', name: 'Ana García López' };
const anaKeys = generateKeyPair();
const holder = (code: string) => ({ code, name: `${code} (simulado)`, ...generateKeyPair() });
const [registrar, authority, organism, tsa, stranger] = [1, 3, 9, 6, 4].map((n) => holder(`PRB00000${n}`));
type Holder = typeof tsa;

const certify = (
    subject: Holder | typeof ANA,
    { publicKey }: { publicKey: Uint8Array },
    over: { isAuthority?: boolean; isTimestamper?: boolean; issuer?: Holder } = {},
) => issueCertificate({ subject, publicKey, issuer: authority, notBefore: START, notAfter: END, ...over });
const certificate = certify(ANA, anaKeys);
const root = certify(authority, authority, { isAuthority: true });
const stamper = certify(tsa, tsa, { isTimestamper: true });

/** Un PDF de otro programa. */
const makePdf = (options: PDFKit.PDFDocumentOptions = {}, write: (doc: PDFKit.PDFDocument) => void = () => {}) =>
    new Promise<Uint8Array>((resolve) => {
        const doc = new PDFDocument(options);
        const chunks: Buffer[] = [];
        doc.on('data', (chunk: Buffer) => chunks.push(chunk));
        doc.on('end', () => resolve(new Uint8Array(Buffer.concat(chunks))));
        doc.text('Contrato de alquiler').addPage().text('Segunda página');
        write(doc);
        doc.end();
    });
const signed = async (
    input: Uint8Array,
    { by = { certificate, secretKey: anaKeys.secretKey }, at = NOW, name = 'contrato.pdf' } = {},
) => {
    const prepared = await preparePdf(input, { person: ANA, name, now: at, host: 'comun.example.org' });
    return signPdf(prepared, by, async (imprint) =>
        createTimestamp(imprint, at, { certificate: stamper, secretKey: tsa.secretKey }),
    );
};
const read = (pdf: Uint8Array): PdfSignature => {
    const found = readPdfSignature(pdf);
    assert.ok(typeof found === 'object', String(found));
    return found;
};
const latin1 = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');
const holeOf = (pdf: Uint8Array) =>
    /\/ByteRange \[ 0 (\d+) (\d+) /.exec(latin1(pdf))!.slice(1).map(Number) as [number, number];
const flipped = (pdf: Uint8Array, at: number, bit = 1) => {
    const changed = pdf.slice();
    changed[at] ^= bit;
    return changed;
};

let input: Uint8Array;
let pdf: Uint8Array;
before(async () => {
    input = await makePdf();
    pdf = await signed(input);
});

describe('signing a PDF', () => {
    it('adds a page and leaves the signature inside', async () => {
        assert.deepEqual(await inspectPdf(input), { pages: 2 });
        const { certificate: found, timestamp } = read(pdf);
        assert.deepEqual(found, certificate);
        assert.ok(timestamp.length > 0);
        assert.match(latin1(pdf), /\/Count 3/);
        // El original no cambia.
        assert.equal(readPdfSignature(input), 'unsigned');
    });

    it('takes a PDF with a form, and any file name', async () => {
        const form = await makePdf({}, (doc) => {
            doc.initForm();
            doc.formText('nombre', 100, 200, 200, 20, { value: 'Ana' });
        });
        const names = ['a'.repeat(300) + '.pdf', 'año\u0301 🙂 契約.pdf', ''];
        for (const name of names) read(await signed(form, { name }));
        assert.match(latin1(await signed(form)), /nombre/);
    });

    it('does not take what it cannot sign', async () => {
        assert.equal(await inspectPdf(pdf), 'signed');
        assert.equal(await inspectPdf(await makePdf({ userPassword: 'secreta' })), 'encrypted');
        assert.equal(await inspectPdf(new Uint8Array(21 * 1024 * 1024)), 'large');
        const garbage = ['', 'hola', '%PDF-1.7 y nada más'];
        for (const text of garbage) assert.equal(await inspectPdf(new TextEncoder().encode(text)), 'broken');
    });

    it('fails without the timestamp of that signature', async () => {
        const prepared = await preparePdf(input, { person: ANA, name: 'x.pdf', now: NOW, host: 'x' });
        const by = { certificate, secretKey: anaKeys.secretKey };
        const other = createTimestamp(new Uint8Array(64), NOW, { certificate: stamper, secretKey: tsa.secretKey });
        await assert.rejects(signPdf(prepared, by, async () => other));
        await assert.rejects(signPdf(prepared, by, () => Promise.reject(new Error('503'))));
        await assert.rejects(
            signPdf(input, by, async () => other),
            /no place/,
        );
    });

    it('is valid for OpenSSL', (t) => {
        if (!execFileSync('openssl', ['version']).toString().startsWith('OpenSSL 3.5')) return t.skip('OpenSSL 3.5');
        const dir = mkdtempSync(join(tmpdir(), 'comun-pdf-'));
        after(() => rmSync(dir, { recursive: true }));
        const [start, end] = holeOf(pdf);
        const hole = Buffer.from(latin1(pdf.subarray(start + 1, end - 1)), 'hex');
        const write = (name: string, bytes: Uint8Array | string) => writeFileSync(join(dir, name), bytes);
        write('signature.der', hole.subarray(0, 4 + hole.readUInt16BE(2)));
        write('ca.pem', toPem(root));
        const verify = (content: Uint8Array) => {
            write('content.bin', content);
            const files = ['-in', 'signature.der', '-content', 'content.bin', '-CAfile', 'ca.pem', '-out', 'out.bin'];
            const at = ['-attime', String(NOW.getTime() / 1000), '-purpose', 'any'];
            const args = ['cms', '-verify', '-binary', '-inform', 'DER', '-cades', ...files, ...at];
            execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' });
        };
        const covered = Buffer.concat([pdf.subarray(0, start), pdf.subarray(end)]);
        verify(covered);
        assert.throws(() => verify(flipped(covered, 100)));
    });
});

describe('a signed PDF that changes', () => {
    // Todos tardan minutos: con EVERY_BYTE=0/4 a 3/4 se prueban enteros, en cuatro procesos. Si no, una muestra distinta cada vez.
    const [part, parts] = (process.env.EVERY_BYTE ?? '').split('/').map(Number);
    const notice = (from: number, to: number, sample: number) => {
        const step = parts || sample;
        for (let i = from + (parts ? part : Math.floor(Math.random() * step)); i < to; i += step) {
            assert.equal(readPdfSignature(flipped(pdf, i)), 'changed', `byte ${i}`);
        }
    };

    it('is noticed in any byte of the document', () => {
        const [start, end] = holeOf(pdf);
        notice(0, start - 200, 97);
        // La marca, el ByteRange y los ángulos del hueco.
        notice(start - 200, start + 1, 5);
        notice(end - 1, pdf.length, 41);
    });

    it('is noticed in any byte of the signature', () => {
        const [start, end] = holeOf(pdf);
        const used = latin1(pdf.subarray(start + 1, end - 1)).replace(/0+$/, '').length;
        notice(start + 1, start + 1 + used, 401);
        // La misma firma escrita de otra forma: con mayúsculas o con algo detrás.
        const letter = latin1(pdf).slice(start, end).search(/[a-f]/);
        assert.equal(readPdfSignature(flipped(pdf, start + letter, 0x20)), 'changed');
        for (const at of [used + 3, end - start - 3]) {
            assert.equal(readPdfSignature(flipped(pdf, start + 1 + at)), 'changed');
        }
    });

    it('is noticed if something is added, cut or signed again', () => {
        const text = (value: string) => new TextEncoder().encode(value);
        const changes = [
            [...pdf, 10],
            [...pdf, ...text('\n%%EOF')],
            [...pdf, ...text('/ByteRange [ 0 1 2 3 ]')],
            [...text(' '), ...pdf],
            [...pdf.slice(0, -1)],
        ];
        for (const bytes of changes) assert.equal(readPdfSignature(new Uint8Array(bytes)), 'changed');
    });

    it('is told apart from another signature and from none', () => {
        const foreign = `${latin1(input)}/ByteRange [ 0 10 20 30 ]`;
        assert.equal(readPdfSignature(Buffer.from(foreign, 'latin1')), 'foreign');
        assert.equal(readPdfSignature(new Uint8Array()), 'unsigned');
    });
});

describe('who signed, and when', () => {
    const hex = (bytes: Uint8Array) => `0x${Buffer.from(bytes).toString('hex')}` as const;
    const seconds = (date: Date) => BigInt(date.getTime() / 1000);
    const owner = ({ code }: Holder, der: Uint8Array, over = {}): KeyOwner => ({
        code,
        keys: [{ certificate: hex(der), endorsement: '0x', validFrom: seconds(START), validUntil: 0n, ...over }],
    });
    const accepted = (by: Holder, der: Uint8Array, over = {}) =>
        owner(by, der, { endorsement: hex(sign(der, registrar.secretKey, { context: AUTHORITY_CONTEXT })), ...over });
    const document = {
        contentHash: hex(signingEntry(certificate)!.root),
        registeredAt: seconds(START) + 60n,
        expiresAt: seconds(END),
        revokedAt: 0n,
    };
    const check = (over: Partial<SignatureEvidence> = {}, from = pdf) =>
        checkSignature({
            ...read(from),
            document,
            organism: owner(organism, certify(organism, organism)),
            authority: accepted(authority, root),
            tsa: owner(tsa, stamper),
            tsaAuthority: accepted(authority, root),
            registrar: owner(registrar, certify(registrar, registrar)),
            ...over,
        });
    const revokedAt = (date: Date) => ({ document: { ...document, revokedAt: seconds(date) } });
    const later = (ms: number) => new Date(NOW.getTime() + ms);

    it('is the person of the certificate, at the time of the stamp', () => {
        assert.deepEqual(check(), { person: ANA, time: NOW });
    });

    it('is still valid if the signature was revoked afterwards, and not before', () => {
        assert.deepEqual(check(revokedAt(later(1000))), { person: ANA, time: NOW });
        for (const ms of [0, -1000]) assert.equal(check(revokedAt(later(ms))), 'inactive');
    });

    it('is not valid outside the year of the certificate', async () => {
        assert.equal(check({ document: { ...document, expiresAt: seconds(NOW) } }), 'inactive');
        // Con el sello aún en vigor.
        const short = issueCertificate({
            subject: ANA,
            publicKey: anaKeys.publicKey,
            issuer: authority,
            notBefore: later(60_000),
            notAfter: END,
        });
        const early = await signed(input, { by: { certificate: short, secretKey: anaKeys.secretKey } });
        const entry = { ...document, contentHash: hex(signingEntry(short)!.root) };
        assert.equal(check({ document: entry }, early), 'inactive');
    });

    it('needs a person, a date and a register that someone accepted answers for', async () => {
        const strangerRoot = certify(stranger, stranger, { isAuthority: true, issuer: stranger });
        const cases: Partial<SignatureEvidence>[] = [
            { document: { ...document, contentHash: hex(new Uint8Array(32)) } },
            { authority: owner(authority, root) },
            { authority: accepted(stranger, strangerRoot) },
            { organism: owner(organism, certify(organism, organism, { issuer: stranger })) },
            { tsa: owner(tsa, certify(tsa, tsa)) },
            { tsa: owner(tsa, stamper, { validUntil: seconds(NOW) }) },
            { tsaAuthority: accepted(stranger, strangerRoot) },
        ];
        for (const [i, over] of cases.entries()) assert.equal(check(over), 'untrusted', `case ${i}`);

        // Un certificado de Ana que se hace otra persona, aunque conste su raíz.
        const [fake, keys] = [
            certify(ANA, stranger, { issuer: { ...authority, ...stranger, code: authority.code } }),
            stranger,
        ];
        const forged = await signed(input, { by: { certificate: fake, secretKey: keys.secretKey } });
        const entry = { ...document, contentHash: hex(signingEntry(fake)!.root) };
        assert.equal(check({ document: entry }, forged), 'untrusted');
    });
});
