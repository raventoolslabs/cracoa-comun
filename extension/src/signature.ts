import { signPdf } from '@comun/core/pdf-signature';
import { generateKeyPair } from '@comun/core/pqc';
import { readPersonCertificate } from '@comun/core/x509';
import { bytesToHex } from 'viem';
import { PUBLIC_API, PUBLIC_URL } from './config.js';
import { withPassword } from './identity.js';
import { preparePdf } from './pdf.js';
import { isActive } from './status.js';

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

/** Una copia firmada, si es la contraseña de esa identidad y la firma sigue activa. */
export const signWithPassword = async (
    { bytes, name }: { bytes: Uint8Array; name: string },
    id: string,
    password: string,
): Promise<Uint8Array | 'wrong' | 'revoked'> => {
    const identity = await withPassword(id, password);
    if (!identity) return 'wrong';
    const { certificate, signing } = identity;
    const info = readPersonCertificate(certificate)!;
    // La página podía llevar abierta desde antes de anularla.
    if (!(await isActive(certificate, info))) return 'revoked';
    const sheet = { person: info.subject, name, now: new Date(), host: new URL(PUBLIC_URL).host };
    const prepared = await preparePdf(bytes, sheet);
    return signPdf(prepared, { certificate, secretKey: generateKeyPair(signing).secretKey }, stamp);
};
