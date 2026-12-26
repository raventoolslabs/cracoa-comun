import { DOCUMENT_REGISTRY, documentRegistryAbi } from '@comun/core/contracts';
import { signPdf } from '@comun/core/pdf-signature';
import { generateKeyPair } from '@comun/core/pqc';
import { mayBeOnItsWay, openSeed, type SealedSeed, signingEntry } from '@comun/core/signing';
import { type PersonCertificateInfo, readPersonCertificate } from '@comun/core/x509';
import { bytesToHex, createPublicClient, http, stringToHex } from 'viem';
import { PUBLIC_API, PUBLIC_URL } from './config.js';
import { preparePdf } from './pdf.js';
import { forgetSignature, storedSignature } from './storage.js';

export interface Signature {
    certificate: Uint8Array;
    seed: SealedSeed;
    info: PersonCertificateInfo;
}

/** La firma de esta cartera, si no ha caducado. */
export const readSignature = async (): Promise<Signature | null> => {
    const stored = await storedSignature();
    if (!stored) return null;
    const certificate = new Uint8Array(stored.certificate);
    const info = readPersonCertificate(certificate);
    return info && info.notAfter > new Date() ? { certificate, seed: stored.seed, info } : null;
};

const ACTIVE = 1;
const UNKNOWN = 0;

/** Se anula en la página, y la cartera no se entera: lo dice la red. Una firma anulada ya no sirve, y se olvida. */
export const isRevoked = async ({ certificate, info }: Signature): Promise<boolean> => {
    const client = createPublicClient({ transport: http(`${PUBLIC_API}/chain`, { retryCount: 0, timeout: 10_000 }) });
    const status = await client.readContract({
        address: DOCUMENT_REGISTRY,
        abi: documentRegistryAbi,
        functionName: 'statusOf',
        args: [BigInt(stringToHex(signingEntry(certificate)!.documentId))],
    });
    if (status === ACTIVE || (status === UNKNOWN && mayBeOnItsWay(info))) return false;
    // Puede haberse creado otra mientras tanto.
    const current = await readSignature();
    if (current && bytesToHex(current.certificate) === bytesToHex(certificate)) await forgetSignature();
    return true;
};

/** El sello de tiempo. Solo sale de aquí la huella de la firma. */
const stamp = async (imprint: Uint8Array): Promise<Uint8Array> => {
    const response = await fetch(`${PUBLIC_API}/timestamp`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imprint: bytesToHex(imprint).slice(2) }),
        signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`The timestamp service answered ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
};

/** Una copia firmada, si es la contraseña y la firma sigue activa. */
export const signWithPassword = async (
    { bytes, name }: { bytes: Uint8Array; name: string },
    signature: Signature,
    password: string,
): Promise<Uint8Array | 'wrong' | 'revoked'> => {
    const opened = await openSeed(signature.seed, password);
    if (!opened) return 'wrong';
    // La página podía llevar abierta desde antes de anularla.
    if (await isRevoked(signature)) return 'revoked';
    const { certificate, info } = signature;
    const sheet = { person: info.subject, name, now: new Date(), host: new URL(PUBLIC_URL).host };
    const prepared = await preparePdf(bytes, sheet);
    return signPdf(prepared, { certificate, secretKey: generateKeyPair(opened).secretKey }, stamp);
};
