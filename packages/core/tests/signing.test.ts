import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { generateKeyPair } from '../src/pqc.js';
import { openSeed, sealSeed, signingEntry } from '../src/signing.js';
import { issueCertificate, isIssuedBy, readCertificate, readPersonCertificate, toPem } from '../src/x509.js';

const [authorityKeys, keys] = [generateKeyPair(), generateKeyPair()];
const authority = { code: 'PRB000003', name: 'Entidad (simulada)', ...authorityKeys };
const ana = { idNumber: '99999999R', name: 'Ana García López' };
const dates = { notBefore: new Date('2026-01-01'), notAfter: new Date('2027-01-01') };
const certify = (extra: object = {}) =>
    issueCertificate({ subject: ana, publicKey: keys.publicKey, issuer: authority, ...dates, ...extra });
const root = issueCertificate({
    subject: authority,
    publicKey: authority.publicKey,
    issuer: authority,
    ...dates,
    isAuthority: true,
});
const organism = certify({ subject: { code: 'PRB000009', name: 'Ayuntamiento (simulado)' } });

describe('the certificate of a person', () => {
    it('says who it is and who certifies it', () => {
        const der = certify();
        const info = readPersonCertificate(der)!;
        assert.deepEqual(info.subject, ana);
        assert.equal(info.issuer.code, authority.code);
        assert.deepEqual(info.publicKey, keys.publicKey);
        assert.equal(info.serial.length, 16);
        assert.deepEqual([info.notBefore, info.notAfter], [dates.notBefore, dates.notAfter]);
        assert.ok(isIssuedBy(der, root));
        const other = generateKeyPair();
        assert.ok(!isIssuedBy(certify({ issuer: { ...authority, ...other } }), root));
    });

    it('never passes for an organism, nor an organism for a person', () => {
        assert.equal(readCertificate(certify()), null);
        assert.equal(readPersonCertificate(organism), null);
        assert.equal(readPersonCertificate(root), null);
        assert.equal(signingEntry(organism), null);
    });

    it('is not read if it can certify, stamps dates or has a wrong DNI', () => {
        const wrong = [
            { isAuthority: true },
            { isTimestamper: true },
            { subject: { ...ana, idNumber: '99999999A' } },
            { subject: { ...ana, idNumber: '99.999.999-R' } },
        ];
        for (const extra of wrong) assert.equal(readPersonCertificate(certify(extra)), null);
        for (const der of [new Uint8Array(), certify().slice(0, -1)]) assert.equal(readPersonCertificate(der), null);
    });

    it('is valid for OpenSSL', (t) => {
        if (!execFileSync('openssl', ['version']).toString().startsWith('OpenSSL 3.5')) return t.skip('OpenSSL 3.5');
        const dir = mkdtempSync(join(tmpdir(), 'comun-signing-'));
        try {
            const [ca, person] = ['ca.pem', 'ana.pem'].map((name) => join(dir, name));
            writeFileSync(ca, toPem(root));
            writeFileSync(person, toPem(certify()));
            const at = String(new Date('2026-06-01').getTime() / 1000);
            const args = ['verify', '-x509_strict', '-attime', at, '-CAfile', ca, person];
            assert.match(execFileSync('openssl', args).toString(), /: OK/);
        } finally {
            rmSync(dir, { recursive: true });
        }
    });
});

describe('what goes to the chain', () => {
    it('is always the same for a certificate, and different for each one', () => {
        const [a, b] = [certify(), certify()];
        assert.deepEqual(signingEntry(a), signingEntry(a));
        assert.match(signingEntry(a)!.documentId, /^[0-9A-HJKMNP-TV-Z]{30}$/);
        assert.equal(signingEntry(a)!.root.length, 32);
        assert.notEqual(signingEntry(a)!.documentId, signingEntry(b)!.documentId);
        assert.notDeepEqual(signingEntry(a)!.root, signingEntry(b)!.root);
    });

    it('covers the whole certificate', () => {
        const der = certify();
        const { root: good } = signingEntry(der)!;
        der[der.length - 1] ^= 1;
        assert.notDeepEqual(signingEntry(der)?.root, good);
    });
});

describe('the password', () => {
    it('opens the key, however its accents are written, and no other does', async () => {
        const sealed = await sealSeed(keys.seed, 'contraseña larga');
        // Como se guarda.
        const stored = JSON.parse(JSON.stringify(sealed));
        assert.deepEqual(await openSeed(stored, 'contraseña larga'.normalize('NFD')), keys.seed);
        assert.equal(await openSeed(stored, 'contrasena larga'), null);
        assert.ok(!JSON.stringify(stored).includes(JSON.stringify([...keys.seed]).slice(1, -1)));
    });
});
