import type { Credential } from '@comun/core/issuance';
import { generateKeyPair, type KeyPair } from '@comun/core/pqc';
import type { Pending } from './messages.js';

// ponytail: sin cifrar, porque la cartera no pide contraseña y las personas son ficticias; se revisa en la fase 6, con la
// firma. Lo lee cualquiera con acceso a este perfil del navegador.
const { local, session } = chrome.storage;

/** La clave de acceso de esta cartera. Se crea sola la primera vez. */
export const accessKeys = async (): Promise<KeyPair> => {
    const { seed } = await local.get<{ seed?: number[] }>('seed');
    if (seed) return generateKeyPair(new Uint8Array(seed));
    const keys = generateKeyPair();
    await local.set({ seed: [...keys.seed] });
    return keys;
};

/** Del más nuevo al más antiguo. */
export const listCertificates = async (): Promise<Credential[]> =>
    (await local.get<{ certificates?: Credential[] }>('certificates')).certificates ?? [];

export const addCertificate = async (certificate: Credential) =>
    local.set({ certificates: [certificate, ...(await listCertificates())] });

export const removeCertificate = async (csv: string) =>
    local.set({ certificates: (await listCertificates()).filter((certificate) => certificate.csv !== csv) });

export const pendingOffer = async (): Promise<Pending | null> =>
    (await session.get<{ pending?: Pending }>('pending')).pending ?? null;
