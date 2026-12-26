import {
    type CredentialOffer,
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
            receive(offer: CredentialOffer): Promise<Receipt>;
            present(request: PresentationRequest): Promise<Presented>;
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

/** Se va a Cl@ve, que vuelve a esta página con `#code=…` o `#error=…`. */
export const identify = async () => {
    const { url, fields }: { url: string; fields: Record<string, string> } = await post('/clave/start');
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

/** Quién se ha identificado, con la oferta de su certificado. null, si hay que identificarse otra vez. */
export const identifiedBy = (code: string): Promise<Identified | null> =>
    post('/issuer/offers', { code }).catch((error: Error) => {
        if (error.cause === 400) return null;
        throw error;
    });
