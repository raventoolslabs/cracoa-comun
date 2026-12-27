import type { SealedSeed } from '@comun/core/signing';
import type { Pending } from './messages.js';

// ponytail: la semilla, sin cifrar, porque pedir y demostrar no lleva contraseña. La lee cualquiera con acceso a este
// perfil del navegador, y con ella y el código de un certificado puede demostrarlo como suyo.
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

/** Se guarda justo antes de reiniciarse, para decirlo después; `tab`, la página de la web que lo ha pedido. */
export const saveUpdated = (tab?: number): Promise<void> => local.set({ updated: tab ?? 'wallet' });

const take = async <T>(area: chrome.storage.StorageArea, key: string): Promise<T | null> => {
    const value = (await area.get<Record<string, T>>(key))[key] ?? null;
    if (value !== null) await area.remove(key);
    return value;
};

/** Lo que guardó saveUpdated, una sola vez. */
export const takeUpdated = () => take<number | 'wallet'>(local, 'updated');

/** La página de la web donde se ha pulsado «Actualizar la cartera», una sola vez. */
export const saveUpdateTab = (tab: number): Promise<void> => session.set({ updateTab: tab });
export const takeUpdateTab = () => take<number>(session, 'updateTab');

export const pendingRequest = async (): Promise<Pending | null> =>
    (await session.get<{ pending?: Pending }>('pending')).pending ?? null;
