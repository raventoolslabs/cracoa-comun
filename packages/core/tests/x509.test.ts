import assert from 'node:assert/strict';
import { createHash, X509Certificate } from 'node:crypto';
import { describe, it } from 'node:test';
import { generateKeyPair } from '../src/pqc.js';
import { type CertificateRequest, fingerprintOf, isIssuedBy, issueCertificate, readCertificate } from '../src/x509.js';

const holder = (code: string, name: string) => ({ code, name, ...generateKeyPair() });
const authority = holder('PRB000003', 'Entidad Certificadora Uno (simulada)');
const city = holder('PRB000010', 'Ayuntamiento de Prueba (simulado)');
const dates = { notBefore: new Date('2027-01-12T00:00:00Z'), notAfter: new Date('2032-01-12T00:00:00Z') };

const issue = (subject: typeof city, issuer: typeof city, extra: Partial<CertificateRequest> = {}) =>
    issueCertificate({ subject, publicKey: subject.publicKey, issuer, ...dates, ...extra });

const root = issue(authority, authority, { isAuthority: true });
const leaf = issue(city, authority);

describe('X.509 certificates with ML-DSA-65', () => {
    it('are valid for OpenSSL', () => {
        const [ca, certificate] = [new X509Certificate(root), new X509Certificate(leaf)];
        assert.equal(ca.verify(ca.publicKey), true);
        assert.equal(certificate.verify(ca.publicKey), true);
        assert.equal(certificate.checkIssued(ca), true);
        assert.deepEqual([ca.ca, certificate.ca], [true, false]);
        assert.match(certificate.subject, /PRUEBA\\?, SIN VALIDEZ LEGAL/);
        assert.notEqual(ca.serialNumber, certificate.serialNumber);
    });

    it('say who they belong to and who issued them', () => {
        assert.deepEqual(readCertificate(leaf), {
            subject: { code: city.code, name: city.name },
            issuer: { code: authority.code, name: authority.name },
            publicKey: city.publicKey,
            ...dates,
            isAuthority: false,
            isTimestamper: false,
        });
        assert.equal(readCertificate(root)?.isAuthority, true);
    });

    it('are checked against the certificate of the authority', () => {
        assert.equal(isIssuedBy(root, root), true);
        assert.equal(isIssuedBy(leaf, root), true);
        // Con el mismo código y nombre, pero otra clave.
        const impostor = holder(authority.code, authority.name);
        assert.equal(isIssuedBy(leaf, issue(impostor, impostor, { isAuthority: true })), false);
        assert.equal(isIssuedBy(issue(city, impostor), root), false);
    });

    it('cannot be issued by an organism', () => {
        const other = holder('PRB000011', 'Otro (simulado)');
        assert.equal(isIssuedBy(issue(other, city), leaf), false);
    });

    it('are rejected with any change', () => {
        for (let i = 0; i < leaf.length; i += i < 400 ? 7 : 211) {
            const changed = leaf.map((byte, j) => (i === j ? byte ^ 1 : byte));
            assert.equal(isIssuedBy(changed, root), false, `byte ${i}`);
        }
        for (const garbage of [new Uint8Array(), leaf.slice(0, 100), new Uint8Array(500).fill(0x30)]) {
            assert.equal(readCertificate(garbage), null);
            assert.equal(isIssuedBy(garbage, root), false);
        }
    });

    it('identify a key by its fingerprint', () => {
        assert.equal(fingerprintOf(city.publicKey), createHash('sha256').update(city.publicKey).digest('hex'));
    });
});
