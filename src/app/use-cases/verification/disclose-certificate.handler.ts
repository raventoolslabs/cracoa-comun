import { timingSafeEqual } from 'node:crypto';
import { accessOf, disclose, DISCLOSED_KEYS } from '@comun/core/disclosure';
import type { Certificate } from '../../../domain/entities/certificate.js';
import type { CertificateRepository } from '../../ports/certificate.repository.js';

export const sameText = (expected: string, given: string): boolean => {
    const [a, b] = [Buffer.from(expected), Buffer.from(given)];
    return a.length === b.length && timingSafeEqual(a, b);
};

/** El certificado, si quien pregunta demuestra que conoce su CSV y su DNI o NIE. Que no exista se responde igual. */
export const openCertificate = async (
    certificates: CertificateRepository,
    organization: string,
    documentId: string,
    access: string,
): Promise<Certificate | null> => {
    const found = await certificates.find(organization, documentId);
    const code = found?.fields.find(({ key }) => key === 'dni_code')?.value;
    return code && sameText(accessOf(code), access) ? found : null;
};

/** El municipio y el código del DNI, con lo justo para llegar a la raíz. El resultado lo decide quien comprueba. */
export class DiscloseCertificateHandler {
    constructor(
        private readonly certificates: CertificateRepository,
        private readonly organization: string,
    ) {}

    async execute(documentId: string, access: string) {
        const found = await openCertificate(this.certificates, this.organization, documentId, access);
        return found && { disclosures: disclose(found.fields, DISCLOSED_KEYS), signature: found.signature };
    }
}
