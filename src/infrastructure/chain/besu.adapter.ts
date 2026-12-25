import {
    CHAIN_ID,
    DOCUMENT_REGISTRY,
    documentRegistryAbi,
    TRUST_REGISTRY,
    trustRegistryAbi,
} from '@comun/core/contracts';
import { readCertificate } from '@comun/core/x509';
import {
    BaseError,
    type ContractFunctionArgs,
    type ContractFunctionName,
    createPublicClient,
    createWalletClient,
    defineChain,
    hexToBytes,
    hexToString,
    http,
    HttpRequestError,
    TimeoutError,
    type TransactionReceipt,
} from 'viem';
import type { CallResult, Chain, Hex, KeyHolder } from '../../app/ports/chain.port.js';
import { ChainUnavailableError } from '../../domain/errors.js';
import type { FileKeyStore } from '../keys/file-key-store.js';

const REQUEST_TIMEOUT = 10_000;
// El de un bloque: ninguna consulta de verdad se acerca.
const CALL_GAS = '0x1c9c380';

export const trustRegistry = { address: TRUST_REGISTRY, abi: trustRegistryAbi } as const;
export const documentRegistry = { address: DOCUMENT_REGISTRY, abi: documentRegistryAbi } as const;

type Contract = typeof trustRegistry | typeof documentRegistry;
type WriteName<C extends Contract> = ContractFunctionName<C['abi'], 'nonpayable'>;

const unavailable = (error: unknown): boolean =>
    error instanceof BaseError &&
    error.walk((cause) => cause instanceof HttpRequestError || cause instanceof TimeoutError) !== null;

export class BesuAdapter implements Chain {
    private readonly chain;
    private readonly client;

    constructor(
        private readonly url: string,
        private readonly keys: FileKeyStore,
    ) {
        this.chain = defineChain({
            id: CHAIN_ID,
            name: 'Cracoa Común',
            nativeCurrency: { name: 'none', symbol: 'NONE', decimals: 18 },
            rpcUrls: { default: { http: [url] } },
        });
        this.client = createPublicClient({ chain: this.chain, transport: this.transport(), pollingInterval: 500 });
    }

    async call(to: Hex, data: Hex): Promise<CallResult> {
        // Se rehace la petición: de quien pregunta solo pasan el contrato y los datos.
        const body = { jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data, gas: CALL_GAS }, 'latest'] };
        try {
            const response = await fetch(this.url, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(body),
                signal: AbortSignal.timeout(REQUEST_TIMEOUT),
            });
            const { result, error } = (await response.json()) as {
                result?: Hex;
                error?: { code: number; message: string; data?: string };
            };
            if (error) return { error: { code: error.code, message: error.message, data: error.data } };
            if (!result) throw new Error(`Unexpected answer (${response.status})`);
            return { result };
        } catch (error) {
            throw new ChainUnavailableError(error);
        }
    }

    blockNumber(): Promise<bigint> {
        return this.reach(() => this.client.getBlockNumber({ cacheTime: 0 }));
    }

    keyHolders(): Promise<KeyHolder[]> {
        return this.reach(async () => {
            const { client } = this;
            const [signerA, signerB, authorityCodes, organismCodes] = await Promise.all([
                client.readContract({ ...trustRegistry, functionName: 'SIGNER_A' }),
                client.readContract({ ...trustRegistry, functionName: 'SIGNER_B' }),
                client.readContract({ ...trustRegistry, functionName: 'authorityCodes' }),
                client.readContract({ ...trustRegistry, functionName: 'organismCodes' }),
            ]);
            const holders = await Promise.all([
                ...authorityCodes.map(async (code) => ({
                    code,
                    ...(await client.readContract({ ...trustRegistry, functionName: 'getAuthority', args: [code] })),
                })),
                ...organismCodes.map(async (code) => ({
                    code,
                    ...(await client.readContract({ ...trustRegistry, functionName: 'getOrganism', args: [code] })),
                })),
            ]);

            return [
                { code: 'SIGNER_A', account: signerA, publicKey: null },
                { code: 'SIGNER_B', account: signerB, publicKey: null },
                ...holders
                    .filter(({ removedAt }) => removedAt === 0n)
                    .map(({ code, account, keys }) => {
                        const key = keys.at(-1);
                        const inForce = key?.validUntil === 0n ? readCertificate(hexToBytes(key.certificate)) : null;
                        return { code: hexToString(code), account, publicKey: inForce?.publicKey ?? null };
                    }),
            ];
        });
    }

    /** Escribe con la cuenta `from` y espera a que quede en un bloque. Si el contrato lo rechaza, no llega a enviarse. */
    async write<C extends Contract, N extends WriteName<C>>(
        from: Hex,
        contract: C,
        functionName: N,
        args: ContractFunctionArgs<C['abi'], 'nonpayable', N>,
    ): Promise<TransactionReceipt> {
        const account = await this.keys.account(from);
        if (!account) throw new Error(`No key in custody for ${from}`);

        return this.reach(async () => {
            const wallet = createWalletClient({ account, chain: this.chain, transport: this.transport() });
            // viem no sigue los tipos de una ABI genérica; la firma del método ya los comprueba.
            const call = { ...contract, functionName, args, account, gasPrice: 0n } as never;
            await this.client.simulateContract(call);
            const receipt = await this.client.waitForTransactionReceipt({
                hash: await wallet.writeContract(call),
                timeout: 60_000,
            });
            // Otra transacción pudo adelantarse entre la prueba y el bloque.
            if (receipt.status !== 'success') throw new Error(`Transaction ${receipt.transactionHash} reverted`);
            return receipt;
        });
    }

    private transport() {
        return http(this.url, { timeout: REQUEST_TIMEOUT, retryCount: 1 });
    }

    private async reach<T>(action: () => Promise<T>): Promise<T> {
        try {
            return await action();
        } catch (error) {
            throw unavailable(error) ? new ChainUnavailableError(error) : error;
        }
    }
}
