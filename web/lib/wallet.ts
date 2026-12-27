import {
    type Created,
    type CredentialOffer,
    type OfferRequest,
    type PresentationRequest,
    type Presented,
    type Receipt,
    WALLET_VERSION,
} from '@comun/core/issuance';
import { useSyncExternalStore } from 'react';
import { PUBLIC_API } from './registry';

declare global {
    interface Window {
        /** Lo pone la cartera (extension/src/page.ts). */
        comun?: {
            version?: number;
            receive(request: OfferRequest): Promise<Receipt>;
            present(request: PresentationRequest): Promise<Presented>;
            createSignature(request: OfferRequest): Promise<Created>;
            /** Desde la 0.4. Al acabar, recarga la página. */
            update?(): void;
        };
    }
}

// La cartera se anuncia antes de que cargue la página, y ya no cambia.
const subscribe = () => () => {};
export type Wallet = 'missing' | 'outdated' | 'ready';
const readWallet = (): Wallet => {
    if (!window.comun) return 'missing';
    return window.comun.version === WALLET_VERSION ? 'ready' : 'outdated';
};

/** Si está instalada. `initial` es lo que se supone en el servidor, que no lo sabe. */
export const useWallet = (initial: Wallet): Wallet => useSyncExternalStore(subscribe, readWallet, () => initial);

const post = async (path: string, body?: unknown) => {
    const response = await fetch(`${PUBLIC_API}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`${path} answered ${response.status}`, { cause: response.status });
    return response.json();
};

/** Se va a Cl@ve, que vuelve a `page` con `#code=…` o `#error=…`. */
export const identify = async (page: 'certificate' | 'signature') => {
    const { url, fields }: { url: string; fields: Record<string, string> } = await post('/clave/start', { page });
    const form = document.createElement('form');
    form.method = 'post';
    form.action = url;
    for (const [name, value] of Object.entries(fields)) {
        const input = document.createElement('input');
        Object.assign(input, { type: 'hidden', name, value });
        form.append(input);
    }
    document.body.append(form);
    form.submit();
};

export interface Identified {
    resident: { idNumber: string; name: string };
    offer: CredentialOffer;
}

export interface OpenedSignature extends Identified {
    /** La que tiene ahora; `since`, YYYY-MM-DD; `expires_at`, en segundos. */
    signature: { since: string; expires_at: number } | null;
    /** Con lo que puede anularla. */
    revocation: string;
}

/** Lo que se le pide a la cartera, con quién lo pide: tiene que estar abierta con su identidad. */
export const requestOf = ({ offer, resident: { idNumber, name } }: Identified): OfferRequest => ({
    offer,
    person: { idNumber, name },
});

/** Canjea un código de los que da identificarse. null, si hay que identificarse otra vez. */
const exchange = (path: string, code: string) =>
    post(path, { code }).catch((error: Error) => {
        if (error.cause === 400) return null;
        throw error;
    });

/** Quién se ha identificado, con la oferta de su certificado. */
export const identifiedBy = (code: string): Promise<Identified | null> => exchange('/issuer/offers', code);

/** Lo mismo, con la oferta de su firma y la que ya tiene. */
export const openSignature = (code: string): Promise<OpenedSignature | null> => exchange('/issuer/signatures', code);

export const revokeSignature = (code: string): Promise<object | null> =>
    exchange('/issuer/signatures/revocation', code);
