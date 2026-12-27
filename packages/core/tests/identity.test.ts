import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    type Identity,
    identityIdOf,
    MAX_IDENTITY_FILE,
    openIdentity,
    readIdentityFile,
    sealIdentity,
    writeIdentityFile,
} from '../src/identity.js';
import { generateKeyPair } from '../src/pqc.js';
import { issueCertificate } from '../src/x509.js';

const [authority, keys] = [generateKeyPair(), generateKeyPair()];
const certificate = issueCertificate({
    subject: { idNumber: '99999999R', name: 'Ana García López' },
    publicKey: keys.publicKey,
    issuer: { code: 'PRB000003', name: 'Entidad (simulada)', ...authority },
    notBefore: new Date('2026-01-01'),
    notAfter: new Date('2027-01-01'),
});
const identity: Identity = { certificate, signing: keys.seed, holder: new Uint8Array(32).fill(7) };
const PASSWORD = 'una contraseña larga';

describe('an identity', () => {
    it('travels in a file that says nothing without the password', async () => {
        const file = writeIdentityFile(await sealIdentity(identity, PASSWORD));
        assert.ok(file.length < MAX_IDENTITY_FILE / 2);
        // Ni en texto ni en números.
        for (const secret of ['99999999R', 'García', PASSWORD]) {
            assert.ok(!file.includes(secret));
            assert.ok(!file.includes([...new TextEncoder().encode(secret)].join()));
        }
        for (const seed of [identity.signing, identity.holder]) assert.ok(!file.includes([...seed].join()));

        const sealed = readIdentityFile(file)!;
        assert.deepEqual(await openIdentity(sealed, PASSWORD), identity);
        assert.equal(await openIdentity(sealed, 'otra contraseña'), null);
        sealed.box[100] ^= 1;
        assert.equal(await openIdentity(sealed, PASSWORD), null);
    });

    it('does not open with the key of another certificate', async () => {
        const other = await sealIdentity({ ...identity, signing: generateKeyPair().seed }, PASSWORD);
        assert.equal(await openIdentity(other, PASSWORD), null);
        await assert.rejects(async () => sealIdentity({ ...identity, holder: new Uint8Array(31) }, PASSWORD));
    });

    it('is not read from any other file', () => {
        const good = {
            format: 'cracoa-comun-ide',
            version: 1,
            salt: Array(16).fill(0),
            iv: Array(12).fill(0),
            box: [1],
        };
        assert.ok(readIdentityFile(JSON.stringify(good)));
        const wrong = [{ format: 'x' }, { version: 2 }, { salt: [1] }, { iv: 'abc' }, { box: [256] }, { box: null }];
        for (const extra of wrong) assert.equal(readIdentityFile(JSON.stringify({ ...good, ...extra })), null);
        for (const text of ['', 'null', '%PDF-1.7', ' '.repeat(MAX_IDENTITY_FILE + 1)]) {
            assert.equal(readIdentityFile(text), null);
        }
    });

    it('is found by its DNI, which is different in each computer', async () => {
        const [one, two] = [new Uint8Array(16).fill(1), new Uint8Array(16).fill(2)];
        assert.equal(await identityIdOf('99999999R', one), await identityIdOf('99999999R', one));
        assert.notEqual(await identityIdOf('99999999R', one), await identityIdOf('99999999R', two));
        assert.notEqual(await identityIdOf('99999999R', one), await identityIdOf('X0000000T', one));
    });
});
