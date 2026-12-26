import type { IdentityProvider } from '../../ports/identity-provider.port.js';
import type { OneTimeStore } from '../../ports/one-time-store.port.js';

export interface PendingIdentification {
    requestId: string;
    /** El secreto del navegador que empezó. */
    browser: string;
}

export interface Identified {
    idNumber: string;
    browser: string;
}

export interface Identification {
    provider: IdentityProvider;
    pending: OneTimeStore<PendingIdentification>;
    /** Quién se ha identificado, hasta que pide el certificado. */
    identified: OneTimeStore<Identified>;
}
