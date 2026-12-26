import type { SealedSeed } from '@comun/core/signing';
import type { Pending } from './messages.js';

// ponytail: la semilla, sin cifrar, porque pedir y demostrar no lleva contraseña y las personas son ficticias. Lo lee cualquiera con
// acceso a este perfil del navegador.
const { local, session } = chrome.storage;

/** De donde salen las claves de todos los certificados de esta cartera. Se crea sola la primera vez. */
export const walletSeed = async (): Promise<Uint8Array> => {
    const { seed } = await local.get<{ seed?: number[] }>('seed');
    if (seed) return new Uint8Array(seed);
    const created = crypto.getRandomValues(new Uint8Array(32));
    await local.set({ seed: [...created] });
    return created;
};

/** La firma: el X.509 y su clave, cifrada con la contraseña. */
export interface StoredSignature {
    certificate: number[];
    seed: SealedSeed;
}

export const storedSignature = async (): Promise<StoredSignature | null> =>
    (await local.get<{ signature?: StoredSignature }>('signature')).signature ?? null;

/** Sustituye a la anterior, que ya está anulada. */
export const saveSignature = (signature: StoredSignature): Promise<void> => local.set({ signature });

export const forgetSignature = (): Promise<void> => local.remove('signature');

export const pendingRequest = async (): Promise<Pending | null> =>
    (await session.get<{ pending?: Pending }>('pending')).pending ?? null;
