import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createFields, disclose, rootOf } from '../src/disclosure.js';
import { dayOf, provesResidence, residenceLimit, residenceWitness } from '../src/residence.js';

const NOW = new Date('2026-12-26T12:00:00Z');
const root = new Uint8Array(32).fill(7);
const journal = (limit: number, of = root) =>
    new Uint8Array([...of, ...new Uint8Array(new Uint32Array([limit]).buffer)]);

describe('three years of residence', () => {
    it('counts the days of Spain', () => {
        assert.equal(dayOf(new Date('2026-12-31T23:30:00Z')), 20270101);
        assert.equal(residenceLimit(NOW), 20231226);
    });

    it('accepts a proof about this certificate, also one from another day', () => {
        assert.ok(provesResidence(journal(20231226), root, NOW));
        assert.ok(provesResidence(journal(20231101), root, NOW));
    });

    it('rejects one about another certificate, with a later limit or with something else in it', () => {
        assert.ok(!provesResidence(journal(20231226, new Uint8Array(32)), root, NOW));
        assert.ok(!provesResidence(journal(20231227), root, NOW));
        assert.ok(!provesResidence(new Uint8Array(0), root, NOW));
        assert.ok(!provesResidence(journal(20231226).slice(0, 35), root, NOW));
        assert.ok(!provesResidence(journal(20231226), new Uint8Array(0), NOW));
    });

    it('writes the input as the program reads it', () => {
        const fields = createFields({
            name: 'Ana',
            dni_code: 'aa',
            municipality: 'Madrid',
            address: 'Calle Mayor 1',
            registered_since: '20210315',
            household: '2',
            holder_key: 'bb',
            issued_on: '20261226',
        });
        assert.equal(rootOf(fields).length, 32);
        const [since] = disclose(fields, ['registered_since']);
        const input = residenceWitness(since, 20231226);
        // fecha[8] ‖ sal[16] ‖ índice ‖ límite ‖ profundidad ‖ camino (stark/tree).
        assert.equal(input.length, 36 + 3 * 32);
        assert.equal(new TextDecoder().decode(input.slice(0, 8)), '20210315');
        assert.deepEqual(input.slice(8, 24), since.salt);
        const view = new DataView(input.buffer, 24, 12);
        assert.deepEqual(
            [0, 4, 8].map((at) => view.getUint32(at, true)),
            [4, 20231226, 3],
        );
        assert.deepEqual(input.slice(36, 68), since.path[0]);
    });
});
