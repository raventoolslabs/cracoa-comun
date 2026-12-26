import type { SigningCertificate } from '../../domain/entities/signing-certificate.js';

export interface SigningCertificateRepository {
    /** Falla si esa persona ya tiene uno sin anular. */
    create(certificate: SigningCertificate): Promise<void>;
    /** El que esa persona no ha anulado, aunque haya caducado. */
    current(organization: string, idNumber: string): Promise<SigningCertificate | null>;
    /** Los que faltan en la red, también los anulados hace menos de una hora: podían estar ya de camino. */
    unregistered(organization: string, now: Date, limit: number): Promise<SigningCertificate[]>;
    /** Guarda solo lo que se le da. */
    complete(
        certificate: SigningCertificate,
        done: Partial<Pick<SigningCertificate, 'registeredAt' | 'revokedAt'>>,
    ): Promise<void>;
}
