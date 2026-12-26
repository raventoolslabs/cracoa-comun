import type { Resident } from '../../domain/entities/certificate.js';

export interface PrintedCertificate {
    resident: Resident;
    /** El nombre de quien lo emite. */
    issuer: string;
    csv: string;
    capturedOn: number;
    expiresAt: Date;
}

export interface CertificatePrinter {
    /** El PDF, con su CSV y su QR. */
    print(certificate: PrintedCertificate): Promise<Uint8Array>;
}
