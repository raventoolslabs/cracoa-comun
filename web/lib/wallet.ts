import type { CredentialOffer } from '@comun/core/issuance';
import { useSyncExternalStore } from 'react';
import { PUBLIC_API } from './registry';

export type Receipt = 'saved' | 'rejected' | 'failed';

declare global {
    interface Window {
        /** Lo pone la cartera (extension/src/page.ts). */
        comun?: { receive(offer: CredentialOffer): Promise<Receipt> };
    }
}

// La cartera se anuncia antes de que cargue la página, y ya no cambia.
const subscribe = () => () => {};
const hasWallet = () => window.comun !== undefined;

/** Si está instalada. `initial` es lo que se supone en el servidor, que no lo sabe. */
export const useWallet = (initial: boolean): boolean => useSyncExternalStore(subscribe, hasWallet, () => initial);

export interface Resident {
    idNumber: string;
    name: string;
}

const issuer = async (path: string, init?: RequestInit) => {
    const response = await fetch(`${PUBLIC_API}/issuer${path}`, { signal: AbortSignal.timeout(15_000), ...init });
    if (!response.ok) throw new Error(`The issuer answered ${response.status}`);
    return response.json();
};

export const listResidents = async (): Promise<Resident[]> => (await issuer('/residents')).residents;

/** Pide la oferta y se la pasa a la cartera. Vuelve cuando la persona la acepta o la rechaza. */
export const requestCertificate = async (idNumber: string): Promise<Receipt> => {
    const offer: CredentialOffer = await issuer('/offers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idNumber }),
    });
    return window.comun ? window.comun.receive(offer) : 'failed';
};
