// Comprueba la red en marcha (pnpm network:check): produce bloques entre los cuatro validadores, sin gas, y solo deja
// escribir a la cuenta autorizada.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createPublicClient, createWalletClient, defineChain, http } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const read = (...path: string[]) => readFileSync(join(import.meta.dirname, ...path), 'utf8');
const { genesis, blockchain } = JSON.parse(read('genesis.json'));
const validators: number = blockchain.nodes.count;

const chain = defineChain({
    id: genesis.config.chainId,
    name: 'Cracoa Común',
    nativeCurrency: { name: 'none', symbol: 'NONE', decimals: 18 },
    rpcUrls: { default: { http: ['http://127.0.0.1:8545'] } },
});
// Los reintentos cubren el arranque de los nodos.
const transport = http(undefined, { retryCount: 6, retryDelay: 500 });
const client = createPublicClient({ chain, transport, pollingInterval: 250 });
const operator = privateKeyToAccount(read('data', 'operator.key') as `0x${string}`);

const send = (account: ReturnType<typeof privateKeyToAccount>) =>
    createWalletClient({ account, chain, transport }).sendTransaction({ to: account.address, gasPrice: 0n, gas: 21_000n });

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
step('the operator writes with no balance and no gas price');

assert.equal(proposers.size, validators, `only ${proposers.size} validators propose blocks`);
step(`the ${validators} validators propose blocks`);

await assert.rejects(send(privateKeyToAccount(generatePrivateKey())), /not authorized/i);
step('any other account is rejected');

// Código de creación con PUSH0 y MCOPY (Shanghai y Cancun), que es lo que genera Solidity para OpenZeppelin 5.
await client.call({ data: '0x5f5f5f5e00' });
step('the EVM runs Cancun code');
