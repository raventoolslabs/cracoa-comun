import type { Person } from '../../../domain/entities/certificate.js';
import type { IdentityProvider } from '../../ports/identity-provider.port.js';
import type { OneTimeStore } from '../../ports/one-time-store.port.js';

/** Las páginas desde las que se puede empezar, y a las que se vuelve. */
export type StartPage = 'certificate' | 'signature';

export interface PendingIdentification {
    page: StartPage;
    requestId: string;
    /** El secreto del navegador que empezó. */
    browser: string;
}

export interface Identified {
    person: Person;
    browser: string;
}

export interface Identification {
    provider: IdentityProvider;
    pending: OneTimeStore<PendingIdentification>;
    /** Quién se ha identificado, hasta que lo usa. */
    identified: OneTimeStore<Identified>;
}
