import type { Certificate } from '../../domain/entities/certificate.js';

export interface CertificateRepository {
    create(certificate: Certificate): Promise<void>;
    find(organization: string, documentId: string): Promise<Certificate | null>;
    /** Los que faltan en la red y aún no han caducado, por su identificador: así el orden no dice cuál se pidió antes. */
    unregistered(organization: string, now: Date, limit: number): Promise<Certificate[]>;
    /** Guarda solo lo que se le da. */
    complete(
        certificate: Certificate,
        done: Partial<Pick<Certificate, 'signature' | 'registeredAt'>>,
    ): Promise<void>;
}
