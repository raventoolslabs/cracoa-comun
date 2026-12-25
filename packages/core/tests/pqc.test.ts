import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { generateKeyPair, ROOT_CONTEXT, sign, verify } from '../src/pqc.js';

interface Vectors {
    keyGen: { tcId: number; seed: string; pk: string; sk: string }[];
    sigGen: { tcId: number; message: string; context: string; rnd?: string; sk: string; signature: string }[];
    sigVer: {
        tcId: number;
        message: string;
        context: string;
        pk: string;
        signature: string;
        testPassed: boolean;
        reason: string;
    }[];
}

const vectors = JSON.parse(readFileSync(new URL('./vectors/ml-dsa-65.json', import.meta.url), 'utf8')) as Vectors;
const bytes = (hex: string) => new Uint8Array(Buffer.from(hex, 'hex'));
const hex = (value: Uint8Array) => Buffer.from(value).toString('hex').toUpperCase();

describe('ML-DSA-65: NIST ACVP vectors', () => {
    // Un fichero recortado de más pasaría en verde sin comprobar nada.
    it('has them all', () => {
        assert.deepEqual([vectors.keyGen.length, vectors.sigGen.length, vectors.sigVer.length], [25, 30, 15]);
        assert.equal(vectors.sigGen.filter((test) => test.rnd).length, 15);
        assert.equal(vectors.sigVer.filter((test) => test.testPassed).length, 3);
    });

    for (const test of vectors.keyGen) {
        it(`keyGen ${test.tcId}`, () => {
            const { publicKey, secretKey } = generateKeyPair(bytes(test.seed));
            assert.equal(hex(publicKey), test.pk);
            assert.equal(hex(secretKey), test.sk);
        });
    }

    for (const test of vectors.sigGen) {
        it(`sigGen ${test.tcId}${test.rnd ? '' : ' (deterministic)'}`, () => {
            const signature = sign(bytes(test.message), bytes(test.sk), {
                context: bytes(test.context),
                extraEntropy: test.rnd ? bytes(test.rnd) : false,
            });
            assert.equal(hex(signature), test.signature);
        });
    }

    for (const test of vectors.sigVer) {
        it(`sigVer ${test.tcId}: ${test.reason}`, () => {
            assert.equal(
                verify(bytes(test.signature), bytes(test.message), bytes(test.pk), bytes(test.context)),
                test.testPassed,
            );
        });
    }
});

describe('ML-DSA-65 against OpenSSL', () => {
    const { seed, publicKey, secretKey } = generateKeyPair();
    const root = crypto.randomBytes(32);
    const b64 = (value: Uint8Array) => Buffer.from(value).toString('base64url');
    const jwk = { kty: 'AKP', alg: 'ML-DSA-65', pub: b64(publicKey) };
    const nodePublic = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    const nodePrivate = crypto.createPrivateKey({ key: { ...jwk, priv: b64(seed) }, format: 'jwk' });

    it('verifies there what is signed here', () => {
        const signature = sign(root, secretKey, { context: ROOT_CONTEXT });
        assert.ok(crypto.verify(null, root, { key: nodePublic, context: ROOT_CONTEXT }, signature));
    });

    it('verifies here what is signed there with the same seed', () => {
        const signature = crypto.sign(null, root, { key: nodePrivate, context: ROOT_CONTEXT });
        assert.ok(verify(signature, root, publicKey, ROOT_CONTEXT));
    });
});

describe('verify', () => {
    const { publicKey, secretKey } = generateKeyPair();
    const root = crypto.randomBytes(32);
    const signature = sign(root, secretKey, { context: ROOT_CONTEXT });

    it('accepts the signature, which changes every time', () => {
        assert.ok(verify(signature, root, publicKey, ROOT_CONTEXT));
        assert.notDeepEqual(sign(root, secretKey, { context: ROOT_CONTEXT }), signature);
    });

    it('rejects a flipped bit, another context and another key', () => {
        const flip = (value: Uint8Array) => value.map((byte, i) => (i === 0 ? byte ^ 1 : byte));

        assert.equal(verify(flip(signature), root, publicKey, ROOT_CONTEXT), false);
        assert.equal(verify(signature, flip(root), publicKey, ROOT_CONTEXT), false);
        assert.equal(verify(signature, root, publicKey, new TextEncoder().encode('other')), false);
        assert.equal(verify(signature, root, generateKeyPair().publicKey, ROOT_CONTEXT), false);
    });

    it('answers false, without throwing, to wrong lengths', () => {
        assert.equal(verify(signature.slice(1), root, publicKey, ROOT_CONTEXT), false);
        assert.equal(verify(new Uint8Array(), root, publicKey, ROOT_CONTEXT), false);
        assert.equal(verify(signature, root, publicKey.slice(1), ROOT_CONTEXT), false);
    });
});
