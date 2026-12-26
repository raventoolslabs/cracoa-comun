import { documentIdOf } from '@comun/core/csv';
import { accessOf, type Disclosure, dniCode } from '@comun/core/disclosure';
import { checkCertificate, type Failure } from '@comun/core/trust';
import { hexToBytes } from 'viem';
import { PUBLIC_API, readDocument } from './registry';

export type CertificateVerification =
    | {
          status: 'confirmed';
          municipality: string;
          organism: string;
          authority: string;
          expiresAt: Date;
          /** Lo que hace falta para preguntar algo más (verify-residence.ts). */
          documentId: string;
          access: string;
          root: Uint8Array;
      }
    | { status: 'mismatch'; failure: Failure | null }
    | { status: 'revoked' }
    | { status: 'preparing' }
    | { status: 'blocked' }
    | { status: 'unavailable' };

interface Disclosed {
    disclosures: (Omit<Disclosure, 'salt' | 'path'> & { salt: string; path: string[] })[];
    signature: string;
}

const decode = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

/** Los datos y la firma; null si el CSV y el DNI o NIE no van juntos. */
const download = async (documentId: string, access: string) => {
    const response = await fetch(`${PUBLIC_API}/certificates/${documentId}/disclosure`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ access }),
        signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 404) return null;
    if (response.status === 429) return 'blocked';
    if (!response.ok) throw new Error(`The issuer answered ${response.status}`);

    const { disclosures, signature } = (await response.json()) as Disclosed;
    return {
        disclosures: disclosures.map(({ salt, path, ...item }) => ({
            ...item,
            salt: decode(salt),
            path: path.map(decode),
        })),
        signature: decode(signature),
    };
};

/**
 * Lo comprueba este navegador. El DNI o NIE y el CSV no salen de aquí: al servidor llega solo una prueba de que se conocen, y a la
 * red, el identificador. `idNumber`, ya normalizado.
 */
export const verifyCertificate = async (csv: string, idNumber: string): Promise<CertificateVerification> => {
    const documentId = documentIdOf(csv);
    const code = await dniCode(idNumber, csv);
    const access = accessOf(code);
    const [answer, registered] = await Promise.allSettled([
        download(documentId, access),
        readDocument(documentId),
    ]);

    // Sin la red no se sabe nada, tampoco que no coincida.
    if (registered.status === 'rejected') return { status: 'unavailable' };
    const entry = registered.value;
    if (entry.status === 'revoked' || entry.status === 'expired') return { status: 'revoked' };
    if (answer.status === 'rejected') return { status: 'unavailable' };
    if (answer.value === 'blocked') return { status: 'blocked' };
    if (!answer.value) return { status: 'mismatch', failure: null };
    if (entry.status !== 'active') return { status: 'preparing' };

    const { disclosures, signature } = answer.value;
    const failure = checkCertificate({ ...entry, dniCode: code, disclosures, signature });
    if (failure) return { status: 'mismatch', failure };

    return {
        status: 'confirmed',
        municipality: disclosures.find(({ key }) => key === 'municipality')!.value,
        organism: entry.organism.name,
        authority: entry.authority.name,
        expiresAt: new Date(Number(entry.document.expiresAt) * 1000),
        documentId,
        access,
        root: hexToBytes(entry.document.contentHash),
    };
};
