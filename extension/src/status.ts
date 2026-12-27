import { DOCUMENT_REGISTRY, documentRegistryAbi } from '@comun/core/contracts';
import { mayBeOnItsWay, signingEntry } from '@comun/core/signing';
import type { PersonCertificateInfo } from '@comun/core/x509';
import { createPublicClient, http, stringToHex } from 'viem';
import { PUBLIC_API } from './config.js';

const ACTIVE = 1;
const UNKNOWN = 0;

/** Si se puede firmar con ella. Se anula en la página, y la cartera no se entera: lo dice la red. */
export const isActive = async (certificate: Uint8Array, info: PersonCertificateInfo): Promise<boolean> => {
    if (info.notAfter <= new Date()) return false;
    const client = createPublicClient({ transport: http(`${PUBLIC_API}/chain`, { retryCount: 0, timeout: 10_000 }) });
    const status = await client.readContract({
        address: DOCUMENT_REGISTRY,
        abi: documentRegistryAbi,
        functionName: 'statusOf',
        args: [BigInt(stringToHex(signingEntry(certificate)!.documentId))],
    });
    return status === ACTIVE || (status === UNKNOWN && mayBeOnItsWay(info));
};
