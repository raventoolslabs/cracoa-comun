// Comprueba la red en marcha (pnpm network:check): produce bloques entre los cuatro validadores, sin gas, solo deja
// escribir a las cuentas autorizadas y arranca con un registro de confianza que coincide con lo publicado fuera.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHAIN_ID, documentRegistryAbi, trustRegistryAbi } from '@comun/core/contracts';
import { AUTHORITY_CONTEXT, verify } from '@comun/core/pqc';
import { fingerprintOf, isIssuedBy, readCertificate } from '@comun/core/x509';
import { createPublicClient, createWalletClient, defineChain, type Hex, hexToBytes, http, stringToHex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { GetStatusHandler } from '../src/app/use-cases/registry/get-status.handler.js';
import { BesuAdapter } from '../src/infrastructure/chain/besu.adapter.js';
import { FileKeyStore } from '../src/infrastructure/keys/file-key-store.js';

const read = (...path: string[]) => readFileSync(join(import.meta.dirname, ...path), 'utf8');
const { blockchain } = JSON.parse(read('genesis.json'));
const validators: number = blockchain.nodes.count;

const chain = defineChain({
    id: CHAIN_ID,
    name: 'Cracoa Común',
    nativeCurrency: { name: 'none', symbol: 'NONE', decimals: 18 },
    rpcUrls: { default: { http: ['http://127.0.0.1:8545'] } },
});
// Los reintentos cubren el arranque de los nodos.
const transport = http(undefined, { retryCount: 6, retryDelay: 500 });
const client = createPublicClient({ chain, transport, pollingInterval: 250 });
const operator = privateKeyToAccount(read('data', 'keys', 'signer-a.key') as `0x${string}`);

const send = (account: ReturnType<typeof privateKeyToAccount>) =>
    createWalletClient({ account, chain, transport }).sendTransaction({
        to: account.address,
        gasPrice: 0n,
        gas: 21_000n,
    });

const step = (text: string) => console.log(`✓ ${text}`);

assert.equal(await client.getChainId(), chain.id);

const proposers = new Set<string>();
// El proponente rota en cada bloque; de sobra, por si alguna ronda se repite.
for (let i = 0; i < validators * 2 && proposers.size < validators; i++) {
    const receipt = await client.waitForTransactionReceipt({ hash: await send(operator), timeout: 40_000 });
    assert.equal(receipt.status, 'success');
    proposers.add((await client.getBlock({ blockNumber: receipt.blockNumber })).miner);
}
assert.equal(await client.getBalance({ address: operator.address }), 0n);
step('an authorized account writes with no balance and no gas price');

assert.equal(proposers.size, validators, `only ${proposers.size} validators propose blocks`);
step(`the ${validators} validators propose blocks`);

await assert.rejects(send(privateKeyToAccount(generatePrivateKey())), /not authorized/i);
step('any other account is rejected');

// Código de creación con PUSH0 y MCOPY (Shanghai y Cancun), que es lo que genera Solidity para OpenZeppelin 5.
await client.call({ data: '0x5f5f5f5e00' });
step('the EVM runs Cancun code');

// --- El registro de confianza del génesis ---

const published = JSON.parse(read('data', 'config', 'published.json'));
const trust = { address: published.trustRegistry as Hex, abi: trustRegistryAbi };
const documents = { address: published.documentRegistry as Hex, abi: documentRegistryAbi };

const registrarCode = await client.readContract({ ...trust, functionName: 'REGISTRAR' });
const [authorityCode] = await client.readContract({ ...trust, functionName: 'authorityCodes' });
const bulletinCode = await client.readContract({ ...documents, functionName: 'BULLETIN' });
assert.equal((await client.readContract({ ...documents, functionName: 'TRUST' })).toLowerCase(), trust.address);

const authority = await client.readContract({ ...trust, functionName: 'getAuthority', args: [authorityCode] });
const registrar = await client.readContract({ ...trust, functionName: 'getOrganism', args: [registrarCode] });
const bulletin = await client.readContract({ ...trust, functionName: 'getOrganism', args: [bulletinCode] });
const [authorityDer, registrarDer, bulletinDer] = [authority, registrar, bulletin].map(({ keys }) =>
    hexToBytes(keys[0].certificate),
);

const { publicKey: registrarKey } = readCertificate(registrarDer)!;
assert.ok(isIssuedBy(registrarDer, authorityDer) && isIssuedBy(bulletinDer, authorityDer));
assert.ok(verify(hexToBytes(authority.keys[0].endorsement), authorityDer, registrarKey, AUTHORITY_CONTEXT));
step('the registrar and the first authority recognize each other in the genesis block');

for (const der of [authorityDer, registrarDer, bulletinDer]) {
    const { subject, publicKey } = readCertificate(der)!;
    assert.equal(fingerprintOf(publicKey), published.fingerprints[subject.code], subject.code);
}
assert.deepEqual(
    Object.keys(published.fingerprints)
        .map((code) => stringToHex(code))
        .sort(),
    [authorityCode, registrarCode, bulletinCode].sort(),
);
step('the fingerprints are the ones published outside the network');

assert.ok(await client.readContract({ ...trust, functionName: 'canIssue', args: [bulletin.account, 8] }));
assert.equal(await client.readContract({ ...trust, functionName: 'canIssue', args: [registrar.account, 8] }), false);
const authorityAccount = privateKeyToAccount(read('data', 'keys', 'PRB000003.key') as Hex);
await assert.rejects(
    client.simulateContract({ ...trust, functionName: 'propose', args: ['0x'], account: authorityAccount }),
    /reverted/,
);
step('the bulletin can publish and the authority cannot change the list');

const keys = new FileKeyStore(join(import.meta.dirname, 'data', 'keys'));
const status = await new GetStatusHandler(new BesuAdapter(chain.rpcUrls.default.http[0], keys), keys).execute();
assert.deepEqual(status.missingKeys, []);
step('the backend holds the keys of everyone in the registry');
