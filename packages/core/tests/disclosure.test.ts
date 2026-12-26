import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { generateCsv } from '../src/csv.js';
import {
    CERTIFICATE_KEYS,
    createFields,
    disclose,
    type Disclosure,
    dniCode,
    parseIdNumber,
    rootFromDisclosure,
    rootOf,
} from '../src/disclosure.js';

const VALUES = {
    name: 'Ana García López',
    dni_code: 'ficticio-0000000000000000',
    municipality: 'Madrid',
    address: 'Calle Mayor 1, 3.º B',
    registered_since: '20210315',
    household: '2',
    holder_key: 'ficticia-0000000000000000',
    issued_on: '20261226',
};
// El mismo certificado, con las mismas sales y la misma raíz, está en stark/tree/src/lib.rs.
const ROOT = 'ba264ecfa09f33c07be2d1c5d81b0827b1a92b390c02849a171b08d3c00459b8';
const hex = (bytes: Uint8Array | null) => bytes && Buffer.from(bytes).toString('hex');
const flip = (bytes: Uint8Array) => bytes.map((byte, i) => (i === 0 ? byte ^ 1 : byte));

describe('data tree', () => {
    it('gives the same root as the Rust one', () => {
        const fields = CERTIFICATE_KEYS.map((key, i) => ({ key, value: VALUES[key], salt: new Uint8Array(16).fill(i) }));
        assert.equal(hex(rootOf(fields)), ROOT);
        // Con relleno: seis datos, hasta ocho hojas.
        assert.equal(hex(rootOf(fields.slice(0, 6))), '547e688e8085d30da1b576700085914d84715bde093922ceec2ef730998eae5a');
    });

    it('hides equal data behind new salts', () => {
        const [a, b] = [createFields(VALUES), createFields(VALUES)];
        assert.notEqual(hex(rootOf(a)), hex(rootOf(b)));
        assert.equal(new Set([...a, ...b].map(({ salt }) => hex(salt))).size, 16);
    });

    it('takes each field to the root, without the others', () => {
        const fields = createFields(VALUES);
        for (const key of CERTIFICATE_KEYS) {
            const [disclosure] = disclose(fields, [key]);
            assert.equal(hex(rootFromDisclosure(disclosure)), hex(rootOf(fields)));
            const others = CERTIFICATE_KEYS.filter((other) => other !== key).map((other) => VALUES[other]);
            assert.ok(!others.some((value) => Object.values(disclosure).includes(value)));
        }
    });

    it('rejects anything changed', () => {
        const fields = createFields(VALUES);
        const [good] = disclose(fields, ['municipality']);
        const changes: Partial<Disclosure>[] = [
            { value: 'Getafe' },
            { key: 'address' },
            { index: 3 },
            { index: -1 },
            { salt: flip(good.salt) },
            { salt: good.salt.slice(1) },
            { path: good.path.with(0, flip(good.path[0])) },
            { path: good.path.slice(1) },
            { path: good.path.with(0, good.path[0].slice(1)) },
        ];
        for (const change of changes) {
            assert.notEqual(hex(rootFromDisclosure({ ...good, ...change })), hex(rootOf(fields)), JSON.stringify(change));
        }
    });

    it('refuses fields that could be read in two ways', () => {
        assert.throws(() => rootOf([{ key: 'a\u001fb', value: 'c', salt: new Uint8Array(16) }]));
        assert.throws(() => rootOf([{ key: 'a', value: 'c', salt: new Uint8Array(15) }]));
        assert.throws(() => rootOf([]));
    });
});

describe('DNI and NIE', () => {
    it('accepts them as a person types them', () => {
        assert.equal(parseIdNumber(' 99.999.999-r '), '99999999R');
        assert.equal(parseIdNumber('0T'), '00000000T');
        assert.equal(parseIdNumber('x-0000000-t'), 'X0000000T');
        assert.equal(parseIdNumber('Y0000000Z'), 'Y0000000Z');
        assert.equal(parseIdNumber('Z0000000M'), 'Z0000000M');
    });

    it('rejects a wrong letter and anything else', () => {
        for (const text of ['99999999A', 'X0000000R', '99999999', 'W0000000T', '999999999R', '', '٩٩٩٩٩٩٩٩R']) {
            assert.equal(parseIdNumber(text), null, text);
        }
    });

    it('mixes the number with the CSV', async () => {
        const [csv, other] = [generateCsv(), generateCsv()];
        const code = await dniCode('99999999R', csv);
        assert.match(code, /^[0-9a-f]{64}$/);
        assert.equal(await dniCode('99999999R', csv), code);
        assert.notEqual(await dniCode('00000000T', csv), code);
        assert.notEqual(await dniCode('99999999R', other), code);
    });

    // Con @noble/hashes y con node:crypto: lo ya emitido deja de comprobarse si cambian los parámetros.
    it('keeps its parameters', async () => {
        assert.equal(await dniCode('99999999R', '7K4QM2XH9TRBVW3E5PZCJ8NFAD6G'), '88d9c8c3aed5389d49cd4bd5329b431abdcf2f858d2f36b960c381893c2bc844');
    });
});
