import { DOCUMENT_REGISTRY, documentRegistryAbi } from '@comun/core/contracts';
import { documentIdOf } from '@comun/core/csv';
import { rootOf } from '@comun/core/disclosure';
import type { Credential } from '@comun/core/issuance';
import { createPublicClient, http, stringToHex, toHex } from 'viem';
import { PUBLIC_URL } from './config.js';
import { fieldsOf } from './issuance.js';

export type Status = 'preparing' | 'valid' | 'invalid' | 'unavailable';

const documents = { address: DOCUMENT_REGISTRY, abi: documentRegistryAbi } as const;
const client = createPublicClient({
    transport: http(new URL('/comun/api/public/chain', PUBLIC_URL).href, { retryCount: 1, timeout: 15_000 }),
});
const [UNKNOWN, ACTIVE] = [0, 1];

/** Lo que dice la red del certificado. */
export const statusOf = async (certificate: Credential): Promise<Status> => {
    if (certificate.expires_at * 1000 <= Date.now()) return 'invalid';
    // El token es el propio identificador (DocumentRegistry.tokenIdOf).
    const args = [BigInt(stringToHex(documentIdOf(certificate.csv)))] as const;
    try {
        const status = await client.readContract({ ...documents, functionName: 'statusOf', args });
        if (status === UNKNOWN) return 'preparing';
        if (status !== ACTIVE) return 'invalid';
        const { contentHash } = await client.readContract({ ...documents, functionName: 'getDocument', args });
        return contentHash === toHex(rootOf(fieldsOf(certificate))) ? 'valid' : 'invalid';
    } catch {
        return 'unavailable';
    }
};
