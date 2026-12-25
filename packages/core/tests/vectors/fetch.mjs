// Regenera ml-dsa-65.json desde los vectores ACVP del NIST: node packages/core/tests/vectors/fetch.mjs
// Solo ML-DSA-65 en su variante pura con contexto (external/pure), la que usa @comun/core/pqc.
import { writeFileSync } from 'node:fs';

const COMMIT = '3adf0837732eab0f801b387692b2db2166687208';
const BASE = `https://raw.githubusercontent.com/usnistgov/ACVP-Server/${COMMIT}/gen-val/json-files/ML-DSA-`;

const load = async (name, fields) => {
    const res = await fetch(`${BASE}${name}-FIPS204/internalProjection.json`);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    const { testGroups } = await res.json();
    return testGroups
        .filter((g) => g.parameterSet === 'ML-DSA-65' && (name === 'keyGen' || g.preHash === 'pure'))
        .flatMap((g) => g.tests)
        .map((test) => Object.fromEntries(fields.filter((f) => f in test).map((f) => [f, test[f]])));
};

const vectors = {
    source: `usnistgov/ACVP-Server@${COMMIT}`,
    keyGen: await load('keyGen', ['tcId', 'seed', 'pk', 'sk']),
    sigGen: await load('sigGen', ['tcId', 'message', 'context', 'rnd', 'sk', 'signature']),
    sigVer: await load('sigVer', ['tcId', 'message', 'context', 'pk', 'signature', 'testPassed', 'reason']),
};

writeFileSync(new URL('ml-dsa-65.json', import.meta.url), `${JSON.stringify(vectors, null, 1)}\n`);
