import { startsOn } from './certificate.js';

/** El certificado con el que una persona firma documentos. El X.509 solo lo tiene su cartera. */
export interface SigningCertificate {
    documentId: string;
    organization: string;
    /** El DNI o NIE: hace falta para anularlo sin la cartera. null, si ya está anulado o ha caducado. */
    idNumber: string | null;
    /** YYYYMMDD, como en la red. */
    capturedOn: number;
    expiresAt: Date;
    root: Uint8Array;
    registeredAt: Date | null;
    revokedAt: Date | null;
}

/** Vale un año, hasta que acaba ese mismo día. */
export const signingExpiryOf = (capturedOn: number): Date =>
    startsOn(capturedOn, (day) =>
        day.setUTCFullYear(day.getUTCFullYear() + 1, day.getUTCMonth(), day.getUTCDate() + 1),
    );
