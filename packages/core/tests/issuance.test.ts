import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    certificateKeys,
    createPresentation,
    createProof,
    linkIdOf,
    readPresentation,
    readProof,
} from '../src/issuance.js';
import { generateKeyPair } from '../src/pqc.js';

const issuer = 'https://comun.example.org/issuer';
const [nonce, document] = ['reto', '0'.repeat(30)];
const { seed, ...keys } = generateKeyPair();

describe('certificateKeys', () => {
    it('gives the same key for the same certificate, and another for any other or in another wallet', () => {
        const { publicKey } = certificateKeys(seed, 'a');
        assert.deepEqual(certificateKeys(seed, 'a').publicKey, publicKey);
        assert.notDeepEqual(certificateKeys(seed, 'b').publicKey, publicKey);
        assert.notDeepEqual(certificateKeys(new Uint8Array(32), 'a').publicKey, publicKey);
    });
});

describe('a presentation', () => {
    const good = createPresentation(keys, { issuer, nonce, document });

    it('says who signs it, for which challenge and which certificate', () => {
        assert.deepEqual(readPresentation(good, issuer), { publicKey: keys.publicKey, nonce, document });
    });

    it('cannot be used to ask for a certificate, nor the other way round', () => {
        assert.equal(readProof(good, issuer), null);
        assert.equal(readPresentation(createProof(keys, { issuer, nonce }), issuer), null);
    });

    it('is rejected if it is altered or for somewhere else', () => {
        const [header, , signature] = good.split('.');
        const other = createPresentation(keys, { issuer, nonce, document: '1'.repeat(30) }).split('.')[1];
        for (const jwt of [`${header}.${other}.${signature}`, `${header}.${other}`, '', 'a.b.c']) {
            assert.equal(readPresentation(jwt, issuer), null);
        }
        assert.equal(readPresentation(good, `${issuer}/other`), null);
    });

    it('is left where only who knows the challenge finds it', () => {
        assert.match(linkIdOf(nonce), /^[0-9a-f]{64}$/);
        assert.notEqual(linkIdOf(nonce), linkIdOf('otro'));
    });
});
