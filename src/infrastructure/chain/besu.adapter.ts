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
    ContractFunctionRevertedError,
    type ContractFunctionArgs,
    type ContractFunctionName,
    createPublicClient,
    createWalletClient,
    decodeEventLog,
    decodeFunctionData,
    defineChain,
    encodeFunctionData,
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
import { CERTIFICATE, type ProposedChange, type Registry } from '../../domain/entities/registry.js';
import { ChainUnavailableError, RegistryRejection } from '../../domain/errors.js';
import type { FileKeyStore } from '../keys/file-key-store.js';

const REQUEST_TIMEOUT = 10_000;
// El de un bloque: ninguna consulta de verdad se acerca.
const CALL_GAS = '0x1c9c380';

export const trustRegistry = { address: TRUST_REGISTRY, abi: trustRegistryAbi } as const;
export const documentRegistry = { address: DOCUMENT_REGISTRY, abi: documentRegistryAbi } as const;

// El token es el propio identificador (DocumentRegistry.tokenIdOf).
const tokenIdOf = (documentId: string): bigint => BigInt(stringToHex(documentId));

type Contract = typeof trustRegistry | typeof documentRegistry;
type WriteName<C extends Contract> = ContractFunctionName<C['abi'], 'nonpayable'>;

const PENDING = 1;
const CONFIRMED = 2;
const REPLACED = 1;

const dateOf = (seconds: bigint): Date => new Date(Number(seconds) * 1000);

const publicKeyOf = (certificate: Hex): Uint8Array => {
    const info = readCertificate(hexToBytes(certificate));
    if (!info) throw new Error('Unreadable certificate in the registry');
    return info.publicKey;
};

const encodeChange = (change: ProposedChange): Hex => {
    const code = stringToHex(change.code);
    const abi = trustRegistryAbi;
    switch (change.type) {
        case 'accept': {
            const { name, account, certificate, endorsement } = change;
            const args = [code, name, account, certificate, endorsement] as const;
            return encodeFunctionData({ abi, functionName: 'acceptAuthority', args });
        }
        case 'set-key': {
            const args = [code, change.certificate, change.endorsement] as const;
            return encodeFunctionData({ abi, functionName: 'setAuthorityKey', args });
        }
        case 'revoke-key': {
            const args = [code, BigInt(change.key), change.since] as const;
            return encodeFunctionData({ abi, functionName: 'revokeAuthorityKey', args });
        }
        case 'remove':
            return encodeFunctionData({ abi, functionName: 'removeAuthority', args: [code] });
    }
};

/** null, si la llamada propuesta no es un cambio de la lista: confirmarla fallaría. */
const decodeChange = (call: Hex): ProposedChange | null => {
    try {
        const { functionName, args } = decodeFunctionData({ abi: trustRegistryAbi, data: call });
        switch (functionName) {
            case 'acceptAuthority': {
                const [code, name, account, certificate, endorsement] = args;
                return { type: 'accept', code: hexToString(code), name, account, certificate, endorsement };
            }
            case 'setAuthorityKey':
                return { type: 'set-key', code: hexToString(args[0]), certificate: args[1], endorsement: args[2] };
            case 'revokeAuthorityKey':
                return { type: 'revoke-key', code: hexToString(args[0]), key: Number(args[1]), since: args[2] };
            case 'removeAuthority':
                return { type: 'remove', code: hexToString(args[0]) };
            default:
                return null;
        }
    } catch {
        return null;
    }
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

    registry(): Promise<Registry> {
        return this.reach(async () => {
            const { client } = this;
            const [registrar, bulletin, organismCodes, authorityCodes] = await Promise.all([
                client.readContract({ ...trustRegistry, functionName: 'REGISTRAR' }),
                client.readContract({ ...documentRegistry, functionName: 'BULLETIN' }),
                client.readContract({ ...trustRegistry, functionName: 'organismCodes' }),
                client.readContract({ ...trustRegistry, functionName: 'authorityCodes' }),
            ]);
            const organisms = organismCodes.map(async (code) => {
                const entry = await client.readContract({
                    ...trustRegistry,
                    functionName: 'getOrganism',
                    args: [code],
                });
                const documents = await client.readContract({
                    ...documentRegistry,
                    functionName: 'balanceOf',
                    args: [entry.account],
                });
                return {
                    ...entry,
                    code: hexToString(code),
                    authority: hexToString(entry.authority),
                    documents: Number(documents),
                };
            });
            const authorities = authorityCodes.map(async (code) => ({
                ...(await client.readContract({ ...trustRegistry, functionName: 'getAuthority', args: [code] })),
                code: hexToString(code),
            }));
            return {
                registrar: hexToString(registrar),
                bulletin: hexToString(bulletin),
                organisms: await Promise.all(organisms),
                authorities: await Promise.all(authorities),
            };
        });
    }

    // ponytail: recorre todas las propuestas; con cientos, buscar solo las pendientes por sus eventos.
    async pendingProposals(): Promise<{ id: number; change: ProposedChange }[]> {
        const count = await this.proposalCount();
        const proposals = await this.reach(() =>
            Promise.all(
                Array.from({ length: count }, async (_, id) => ({
                    id,
                    ...(await this.client.readContract({
                        ...trustRegistry,
                        functionName: 'getProposal',
                        args: [BigInt(id)],
                    })),
                })),
            ),
        );
        return proposals.flatMap(({ id, status, call }) => {
            const change = status === PENDING ? decodeChange(call) : null;
            return change ? [{ id, change }] : [];
        });
    }

    async propose(change: ProposedChange): Promise<number> {
        const { logs } = await this.write(await this.signer('SIGNER_A'), trustRegistry, 'propose', [
            encodeChange(change),
        ]);
        const { args } = decodeEventLog({ abi: trustRegistryAbi, eventName: 'Proposed', ...logs[0] });
        return Number(args.id);
    }

    async confirm(proposal: number): Promise<void> {
        await this.write(await this.signer('SIGNER_B'), trustRegistry, 'confirm', [BigInt(proposal)]);
    }

    async reject(proposal: number): Promise<void> {
        await this.write(await this.signer('SIGNER_B'), trustRegistry, 'reject', [BigInt(proposal)]);
    }

    async addOrganism(
        authority: Hex,
        organism: { code: string; name: string; account: Hex; documentTypes: bigint; certificate: Uint8Array },
    ): Promise<void> {
        const { code, name, account, documentTypes, certificate } = organism;
        await this.write(authority, trustRegistry, 'addOrganism', [
            stringToHex(code),
            name,
            account,
            documentTypes,
            toHex(certificate),
        ]);
    }

    async setOrganismKey(authority: Hex, code: string, certificate: Uint8Array): Promise<void> {
        await this.write(authority, trustRegistry, 'setOrganismKey', [stringToHex(code), toHex(certificate)]);
    }

    async revokeOrganismKey(authority: Hex, code: string, key: number, since: bigint): Promise<void> {
        await this.write(authority, trustRegistry, 'revokeOrganismKey', [stringToHex(code), BigInt(key), since]);
    }

    async removeOrganism(authority: Hex, code: string): Promise<void> {
        await this.write(authority, trustRegistry, 'removeOrganism', [stringToHex(code)]);
    }

    private signer(functionName: 'SIGNER_A' | 'SIGNER_B'): Promise<Hex> {
        return this.reach(() => this.client.readContract({ ...trustRegistry, functionName }));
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

    async registerCertificates(
        account: Hex,
        entries: { documentId: string; capturedOn: number; expiresAt: Date; root: Uint8Array }[],
    ): Promise<void> {
        await this.write(account, documentRegistry, 'registerBatch', [
            entries.map(({ documentId, capturedOn, expiresAt, root }) => ({
                documentId: stringToHex(documentId),
                documentType: CERTIFICATE,
                capturedOn,
                expiresAt: BigInt(expiresAt.getTime() / 1000),
                root: toHex(root),
            })),
        ]);
    }

    async registeredAt(documentId: string): Promise<Date | null> {
        const document = await this.findDocument(documentId);
        return document && dateOf(document.registeredAt);
    }

    async documentOwner(documentId: string): Promise<{ organism: string; documentType: number } | null> {
        const document = await this.findDocument(documentId);
        return document && { organism: hexToString(document.organism), documentType: document.documentType };
    }

    async revokeDocument(account: Hex, documentId: string): Promise<void> {
        await this.write(account, documentRegistry, 'revoke', [tokenIdOf(documentId)]);
    }

    private findDocument(documentId: string) {
        return this.reach(async () => {
            const args = [tokenIdOf(documentId)] as const;
            const status = await this.client.readContract({ ...documentRegistry, functionName: 'statusOf', args });
            if (status === 0) return null;
            return this.client.readContract({ ...documentRegistry, functionName: 'getDocument', args });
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
            if (unavailable(error)) throw new ChainUnavailableError(error);
            const rejection =
                error instanceof BaseError && error.walk((cause) => cause instanceof ContractFunctionRevertedError);
            if (rejection instanceof ContractFunctionRevertedError && rejection.data) {
                throw new RegistryRejection(rejection.data.errorName);
            }
            throw error;
        }
    }
}
