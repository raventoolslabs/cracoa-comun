import type { Pending } from './messages.js';

// ponytail: sin cifrar, porque pedir y demostrar no lleva contraseña y las personas son ficticias. Lo lee cualquiera con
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

export const pendingRequest = async (): Promise<Pending | null> =>
    (await session.get<{ pending?: Pending }>('pending')).pending ?? null;
