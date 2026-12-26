import { DOCUMENT_REGISTRY, documentRegistryAbi, TRUST_REGISTRY, trustRegistryAbi } from '@comun/core/contracts';
import { createPublicClient, hexToString, http, stringToHex } from 'viem';

// fetch no añade el basePath.
export const PUBLIC_API = '/comun/api/public';

const trust = { address: TRUST_REGISTRY, abi: trustRegistryAbi } as const;
const documents = { address: DOCUMENT_REGISTRY, abi: documentRegistryAbi } as const;

type Code = `0x${string}`;

// La ruta pública hace de nodo: solo admite consultas a los dos contratos.
const client = createPublicClient({ transport: http(`${PUBLIC_API}/chain`, { retryCount: 1, timeout: 15_000 }) });

const organism = async (code: Code) => {
    const found = await client.readContract({ ...trust, functionName: 'getOrganism', args: [code] });
    return { ...found, code: hexToString(code) };
};
const authority = async (code: Code) => {
    const found = await client.readContract({ ...trust, functionName: 'getAuthority', args: [code] });
    return { ...found, code: hexToString(code) };
};
export type Organism = Awaited<ReturnType<typeof organism>>;
export type Authority = Awaited<ReturnType<typeof authority>>;

const registrar = async () => organism(await client.readContract({ ...trust, functionName: 'REGISTRAR' }));

const STATUS = ['unknown', 'active', 'revoked', 'expired'] as const;

/** Lo que la red guarda de un documento, vigente o no. */
export const readRecord = async (documentId: string) => {
    const args = [BigInt(stringToHex(documentId))] as const;
    const status = STATUS[await client.readContract({ ...documents, functionName: 'statusOf', args })];
    if (status === 'unknown') return null;
    const document = await client.readContract({ ...documents, functionName: 'getDocument', args });
    return { ...document, status, organism: hexToString(document.organism) };
};

/** El documento con quien lo emitió, quien lo certifica y el registrador; solo el estado, si no está vigente. */
export const readDocument = async (documentId: string) => {
    const args = [BigInt(stringToHex(documentId))] as const;
    const status = STATUS[await client.readContract({ ...documents, functionName: 'statusOf', args })];
    if (status !== 'active') return { status };

    const [document, registrarEntry] = await Promise.all([
        client.readContract({ ...documents, functionName: 'getDocument', args }),
        registrar(),
    ]);
    const issuer = await organism(document.organism);
    return {
        status,
        document,
        organism: issuer,
        authority: await authority(issuer.authority),
        registrar: registrarEntry,
    };
};

export const readRegistry = async () => {
    const [registrarEntry, organismCodes, authorityCodes] = await Promise.all([
        registrar(),
        client.readContract({ ...trust, functionName: 'organismCodes' }),
        client.readContract({ ...trust, functionName: 'authorityCodes' }),
    ]);
    const [organisms, authorities] = await Promise.all([
        Promise.all(organismCodes.map(organism)),
        Promise.all(authorityCodes.map(authority)),
    ]);
    return { registrar: registrarEntry, organisms, authorities };
};
