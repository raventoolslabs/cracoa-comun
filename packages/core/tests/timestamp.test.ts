import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { createCms, readCms } from '../src/cms.js';
import { AUTHORITY_CONTEXT, generateKeyPair, sign } from '../src/pqc.js';
import { createTimestamp, imprintOf, readTimestamp } from '../src/timestamp.js';
import { type KeyOwner, trustedTime } from '../src/trust.js';
import { issueCertificate, readCertificate, toPem } from '../src/x509.js';

const START = new Date('2027-01-12T00:00:00Z');
const NOW = new Date('2027-01-15T10:30:15.750Z');
const holder = (code: string) => ({ code, name: `${code} (simulado)`, ...generateKeyPair() });
const [registrar, authority, tsa] = ['PRB000001', 'PRB000003', 'PRB000006'].map(holder);
type Holder = typeof tsa;

const certify = (subject: Holder, over: { isAuthority?: boolean; isTimestamper?: boolean; issuer?: Holder } = {}) =>
    issueCertificate({
        subject,
        publicKey: subject.publicKey,
        issuer: authority,
        notBefore: START,
        notAfter: new Date('2032-01-12T00:00:00Z'),
        ...over,
    });
const root = certify(authority, { isAuthority: true });
const certificate = certify(tsa, { isTimestamper: true });
const signature = crypto.getRandomValues(new Uint8Array(3309));
const stamp = (by = { certificate, secretKey: tsa.secretKey }, at = NOW) =>
    createTimestamp(imprintOf(signature), at, by);
const token = stamp();

const hex = (bytes: Uint8Array) => `0x${Buffer.from(bytes).toString('hex')}` as const;
const seconds = (date: Date) => BigInt(date.getTime() / 1000);
const owner = ({ code }: Holder, der: Uint8Array, over = {}): KeyOwner => ({
    code,
    keys: [{ certificate: hex(der), endorsement: '0x', validFrom: seconds(START), validUntil: 0n, ...over }],
});
const endorsement = hex(sign(root, registrar.secretKey, { context: AUTHORITY_CONTEXT }));
const evidence = {
    tsa: owner(tsa, certificate),
    authority: owner(authority, root, { endorsement }),
    registrar: owner(registrar, certify(registrar)),
};

const dir = mkdtempSync(join(tmpdir(), 'comun-'));
after(() => rmSync(dir, { recursive: true }));
const openssl = (...args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
// ML-DSA llegó a OpenSSL en la 3.5.
const [, major, minor] = /^OpenSSL (\d+)\.(\d+)/.exec(String(openssl('version'))) ?? [];
const skip = Number(major) * 100 + Number(minor) < 305 && 'OpenSSL 3.5 is needed';

describe('a timestamp', () => {
    it('says when, for that signature, and who says it', () => {
        assert.deepEqual(readTimestamp(token, signature), { time: new Date('2027-01-15T10:30:15Z'), certificate });
        assert.equal(readTimestamp(token, signature.slice(1)), null);
        assert.notDeepEqual(stamp(), token);
    });

    it('is valid for OpenSSL', { skip }, () => {
        writeFileSync(join(dir, 'token.der'), token);
        writeFileSync(join(dir, 'ca.pem'), toPem(root));
        const verify = ['cms', '-verify', '-inform', 'DER', '-in', 'token.der', '-CAfile', 'ca.pem', '-cades'];
        const at = ['-attime', String(Math.floor(NOW.getTime() / 1000))];
        openssl(...verify, '-purpose', 'timestampsign', ...at, '-out', 'tst.der');
        const text = String(openssl('ts', '-reply', '-in', 'token.der', '-token_in', '-text'));
        assert.match(text, /Hash Algorithm: sha512/);
        assert.match(text, /Policy OID: 2\.999\.1/);
        assert.match(text, /Jan 15 10:30:15 2027 GMT/);
    });

    it('is rejected with any change', () => {
        for (let i = 0; i < token.length; i += i < 200 ? 11 : 397) {
            const changed = token.map((byte, j) => (i === j ? byte ^ 1 : byte));
            assert.equal(readTimestamp(changed, signature), null, `byte ${i}`);
        }
        const garbage = [new Uint8Array(), token.slice(0, -1), new Uint8Array([...token, 0])];
        for (const bytes of garbage) assert.equal(readTimestamp(bytes, signature), null);
    });

    it('cannot be another kind of signature', () => {
        const other = createCms({ type: '1.2.840.113549.1.7.1', content: signature, certificate }, tsa.secretKey);
        assert.ok(readCms(other));
        assert.equal(readTimestamp(other, signature), null);
    });
});

describe('trustedTime', () => {
    it('accepts a service that is certified for it', () => {
        assert.deepEqual(trustedTime(token, signature, evidence), new Date('2027-01-15T10:30:15Z'));
        assert.equal(readCertificate(certificate)?.isTimestamper, true);
    });

    it('rejects an organism that does not put dates', () => {
        const plain = certify(tsa);
        assert.equal(readCertificate(plain)?.isTimestamper, false);
        const made = stamp({ certificate: plain, secretKey: tsa.secretKey });
        assert.equal(trustedTime(made, signature, { ...evidence, tsa: owner(tsa, plain) }), null);
    });

    it('rejects a key that is not in the registry, or was closed by then', () => {
        const other = holder(tsa.code);
        const foreign = certify(other, { isTimestamper: true });
        const made = stamp({ certificate: foreign, secretKey: other.secretKey });
        assert.equal(trustedTime(made, signature, evidence), null);
        // La misma clave, con un certificado que nadie inscribió.
        const again = stamp({ certificate: certify(tsa, { isTimestamper: true }), secretKey: tsa.secretKey });
        assert.equal(trustedTime(again, signature, evidence), null);

        const until = (validUntil: bigint) => ({ ...evidence, tsa: owner(tsa, certificate, { validUntil }) });
        const at = BigInt(Math.floor(NOW.getTime() / 1000));
        assert.equal(trustedTime(token, signature, until(at)), null);
        assert.ok(trustedTime(token, signature, until(at + 1n)));
        assert.equal(trustedTime(stamp(undefined, new Date('2027-01-11')), signature, evidence), null);
    });

    it('rejects one that no accepted authority certified', () => {
        const stranger = holder(authority.code);
        const foreign = certify(tsa, { isTimestamper: true, issuer: stranger });
        const made = stamp({ certificate: foreign, secretKey: tsa.secretKey });
        assert.equal(trustedTime(made, signature, { ...evidence, tsa: owner(tsa, foreign) }), null);
    });
});
