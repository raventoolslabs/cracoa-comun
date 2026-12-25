import {
    CHAIN_ID,
    DOCUMENT_REGISTRY,
    documentRegistryAbi,
    TRUST_REGISTRY,
    trustRegistryAbi,
} from '@comun/core/contracts';
import { fingerprintOf, readCertificate } from '@comun/core/x509';
import {
    BaseError,
    type ContractFunctionArgs,
    type ContractFunctionName,
    createPublicClient,
    createWalletClient,
    decodeFunctionData,
    defineChain,
    hexToBytes,
    hexToString,
    http,
    HttpRequestError,
    TimeoutError,
    stringToHex,
    toHex,
    type TransactionReceipt,
} from 'viem';
import type { CallResult, Chain, Hex, KeyHolder } from '../../app/ports/chain.port.js';
import type { AuthorityChange } from '../../domain/entities/announcement.js';
import { ChainUnavailableError } from '../../domain/errors.js';
import type { FileKeyStore } from '../keys/file-key-store.js';

const REQUEST_TIMEOUT = 10_000;
// El de un bloque: ninguna consulta de verdad se acerca.
const CALL_GAS = '0x1c9c380';

export const trustRegistry = { address: TRUST_REGISTRY, abi: trustRegistryAbi } as const;
export const documentRegistry = { address: DOCUMENT_REGISTRY, abi: documentRegistryAbi } as const;

type Contract = typeof trustRegistry | typeof documentRegistry;
type WriteName<C extends Contract> = ContractFunctionName<C['abi'], 'nonpayable'>;

const CONFIRMED = 2;
const REPLACED = 1;

const dateOf = (seconds: bigint): Date => new Date(Number(seconds) * 1000);

const publicKeyOf = (certificate: Hex): Uint8Array => {
    const info = readCertificate(hexToBytes(certificate));
    if (!info) throw new Error('Unreadable certificate in the registry');
    return info.publicKey;
};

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

    genesis() {
        return this.reach(async () => {
            const { client } = this;
            const [block, registrarCode, bulletinCode, [authorityCode]] = await Promise.all([
                client.getBlock({ blockNumber: 0n }),
                client.readContract({ ...trustRegistry, functionName: 'REGISTRAR' }),
                client.readContract({ ...documentRegistry, functionName: 'BULLETIN' }),
                client.readContract({ ...trustRegistry, functionName: 'authorityCodes' }),
            ]);
            const holders = await Promise.all([
                client.readContract({ ...trustRegistry, functionName: 'getOrganism', args: [registrarCode] }),
                client.readContract({ ...trustRegistry, functionName: 'getOrganism', args: [bulletinCode] }),
                client.readContract({ ...trustRegistry, functionName: 'getAuthority', args: [authorityCode] }),
            ]);
            const codes = [registrarCode, bulletinCode, authorityCode];
            return {
                startedAt: dateOf(block.timestamp),
                holders: holders.map(({ name, keys }, i) => ({
                    code: hexToString(codes[i]),
                    name,
                    publicKey: publicKeyOf(keys[0].certificate),
                })),
            };
        });
    }

    async proposalCount(): Promise<number> {
        return Number(
            await this.reach(() => this.client.readContract({ ...trustRegistry, functionName: 'proposalCount' })),
        );
    }

    confirmedChange(proposal: number): Promise<AuthorityChange | null> {
        return this.reach(async () => {
            const { status, call } = await this.client.readContract({
                ...trustRegistry,
                functionName: 'getProposal',
                args: [BigInt(proposal)],
            });
            if (status !== CONFIRMED) return null;

            const { functionName, args } = decodeFunctionData({ abi: trustRegistryAbi, data: call });
            const code = args![0] as Hex;
            const authority = await this.client.readContract({
                ...trustRegistry,
                functionName: 'getAuthority',
                args: [code],
            });
            const { name, keys } = authority;
            const fingerprint = (certificate: Hex) => fingerprintOf(publicKeyOf(certificate));

            // Las fechas, del registro: el anuncio puede publicarse más tarde.
            switch (functionName) {
                case 'acceptAuthority':
                    return {
                        type: 'accepted',
                        name,
                        since: dateOf(authority.acceptedAt),
                        fingerprint: fingerprint(args[3]),
                    };
                case 'setAuthorityKey': {
                    const index = keys.findIndex(({ certificate }) => certificate === args[1]);
                    return {
                        type: 'key-changed',
                        name,
                        since: dateOf(keys[index].validFrom),
                        fingerprint: fingerprint(args[1]),
                        // Una revocada ya tuvo su anuncio, y no es solo «la anterior».
                        previous:
                            keys[index - 1]?.closure === REPLACED ? fingerprint(keys[index - 1].certificate) : null,
                    };
                }
                case 'revokeAuthorityKey':
                    return {
                        type: 'key-revoked',
                        name,
                        since: dateOf(args[2]),
                        fingerprint: fingerprint(keys[Number(args[1])].certificate),
                    };
                case 'removeAuthority':
                    return { type: 'removed', name, since: dateOf(authority.removedAt) };
                default:
                    throw new Error(`Unexpected change ${functionName}`);
            }
        });
    }

    async bulletin(): Promise<KeyHolder> {
        const code = hexToString(
            await this.reach(() => this.client.readContract({ ...documentRegistry, functionName: 'BULLETIN' })),
        );
        const holder = (await this.keyHolders()).find((candidate) => candidate.code === code);
        if (!holder) throw new Error('The bulletin is not registered');
        return holder;
    }

    async registerAnnouncement(entry: { csv: string; capturedOn: number; pdfHash: Uint8Array; url: string }) {
        const { account } = await this.bulletin();
        const { csv, capturedOn, pdfHash, url } = entry;
        await this.write(account, documentRegistry, 'registerPublic', [csv, capturedOn, toHex(pdfHash), url]);
    }

    registeredAt(documentId: string): Promise<Date | null> {
        return this.reach(async () => {
            // El token es el propio identificador (DocumentRegistry.tokenIdOf).
            const args = [BigInt(stringToHex(documentId))] as const;
            const status = await this.client.readContract({ ...documentRegistry, functionName: 'statusOf', args });
            if (status === 0) return null;
            const document = await this.client.readContract({ ...documentRegistry, functionName: 'getDocument', args });
            return dateOf(document.registeredAt);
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
