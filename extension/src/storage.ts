import type { Sealed } from '@comun/core/signing';
import type { Pending } from './messages.js';

const { local, session } = chrome.storage;

/** Una identidad en este ordenador: cifrada, y localizada por un código que no dice de quién es. */
export interface StoredIdentity {
    id: string;
    sealed: Sealed;
    /** Si se ha exportado desde que tiene esta contraseña. */
    exported: boolean;
}

export const storedIdentities = async (): Promise<StoredIdentity[]> =>
    (await local.get<{ identities?: StoredIdentity[] }>('identities')).identities ?? [];

/** La guarda en lugar de la que hubiera con ese código. */
export const storeIdentity = async (identity: StoredIdentity): Promise<void> => {
    const others = (await storedIdentities()).filter(({ id }) => id !== identity.id);
    await local.set({ identities: [...others, identity] });
};

export const removeIdentity = async (removed: string): Promise<void> => {
    await local.set({ identities: (await storedIdentities()).filter(({ id }) => id !== removed) });
};

/** Con la que se calculan esos códigos en este ordenador. */
export const deviceSalt = async (): Promise<Uint8Array> => {
    const { device } = await local.get<{ device?: number[] }>('device');
    if (device) return new Uint8Array(device);
    const created = crypto.getRandomValues(new Uint8Array(16));
    await local.set({ device: [...created] });
    return created;
};

/** Lo que guardaba sin cifrar la cartera hasta la 0.4: la semilla de los certificados y, si la había, la firma. */
export interface Legacy {
    seed?: number[];
    signature?: { certificate: number[]; seed: Sealed };
}

export const storedLegacy = (): Promise<Legacy> => local.get<Legacy>(['seed', 'signature']);
export const removeLegacy = (): Promise<void> => local.remove(['seed', 'signature']);

/** La identidad abierta. Solo en memoria, y sin la clave de la firma: para firmar se escribe la contraseña. */
export interface StoredOpen {
    id: string;
    certificate: number[];
    holder: number[];
}

const LOCK_MINUTES = 15;
/** La alarma con la que background.ts bloquea la cartera. */
export const LOCK_ALARM = 'lock';

export const storedOpen = async (): Promise<StoredOpen | null> => {
    const { open, until = 0 } = await session.get<{ open?: StoredOpen; until?: number }>(['open', 'until']);
    if (!open || Date.now() < until) return open ?? null;
    // Con el ordenador suspendido, la alarma puede llegar tarde.
    await lock();
    return null;
};

/** Vuelve a contar los minutos hasta que se bloquea sola. */
export const keepOpen = async (): Promise<void> => {
    if (!(await storedOpen())) return;
    await session.set({ until: Date.now() + LOCK_MINUTES * 60_000 });
    await chrome.alarms.create(LOCK_ALARM, { delayInMinutes: LOCK_MINUTES });
};

export const storeOpen = async (open: StoredOpen): Promise<void> => {
    await session.set({ open, until: Date.now() + LOCK_MINUTES * 60_000 });
    await keepOpen();
};

export const lock = (): Promise<void> => session.remove(['open', 'until']);

/** Avisa cuando se abre o se bloquea, también desde otra ventana. */
export const onOpenChange = (listener: () => void): (() => void) => {
    const changed = (changes: Record<string, unknown>) => {
        if ('open' in changes) listener();
    };
    session.onChanged.addListener(changed);
    return () => session.onChanged.removeListener(changed);
};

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
