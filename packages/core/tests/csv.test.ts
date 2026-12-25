import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    documentIdOf,
    eniIdentifier,
    formatCsv,
    generateCsv,
    parseCsv,
    verificationQr,
    verificationUrl,
} from '../src/csv.js';

const CSV = '7K4QM2XH9TRBVW3E5PZCJ8NFAD6G';
const PUBLIC_URL = 'https://comun.example.com';

describe('CSV', () => {
    it('generates codes that survive being printed and typed back', () => {
        const codes = Array.from({ length: 1000 }, generateCsv);
        for (const csv of codes) assert.equal(parseCsv(formatCsv(csv)), csv);
        assert.equal(new Set(codes).size, codes.length);
        // Los 32 símbolos salen todos: si faltara alguno, habría menos de 140 bits.
        assert.equal(new Set(codes.join('')).size, 32);
    });

    it('accepts it as a person types it', () => {
        assert.equal(formatCsv(CSV), '7K4Q-M2XH-9TRB-VW3E-5PZC-J8NF-AD6G');
        assert.equal(parseCsv(' 7k4q m2xh-9trb vw3e 5pzc j8nf ad6g\n'), CSV);
        assert.equal(parseCsv('oil0'.repeat(7)), '0110'.repeat(7));
    });

    it('rejects what cannot be one', () => {
        for (const input of ['', CSV.slice(1), `${CSV}0`, CSV.replace('7', 'U'), CSV.replace('7', 'ñ')]) {
            assert.equal(parseCsv(input), null, input);
        }
    });
});

describe('ENI identifier', () => {
    it('is always the same for a CSV', () => {
        // Fijo: si cambia, los documentos ya registrados dejan de encontrarse.
        assert.equal(documentIdOf(CSV), '8K19KC00DNR03B4ARX0073420BJ5RQ');
        assert.equal(eniIdentifier('PRB000010', 2027, CSV), 'ES_PRB000010_2027_8K19KC00DNR03B4ARX0073420BJ5RQ');
        assert.match(documentIdOf(generateCsv()), /^[0-9A-HJKMNP-TV-Z]{30}$/);
    });

    it('rejects a code that is not DIR3', () => {
        for (const organism of ['PRB1', 'prb000010', 'PRB00_010']) {
            assert.throws(() => eniIdentifier(organism, 2027, CSV), organism);
        }
    });
});

describe('verification QR', () => {
    it('carries the CSV where servers do not see it, and nothing else', () => {
        const url = new URL(verificationUrl(PUBLIC_URL, CSV));
        assert.equal(url.hash, `#${CSV}`);
        assert.equal(url.pathname + url.search, '/comun/public/verify');
        assert.equal(url.origin, PUBLIC_URL);
    });

    it('is a square of modules', () => {
        const modules = verificationQr(PUBLIC_URL, CSV);
        assert.ok(modules.length >= 21);
        for (const row of modules) assert.equal(row.length, modules.length);
    });
});
