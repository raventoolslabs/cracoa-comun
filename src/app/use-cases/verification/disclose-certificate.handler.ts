import { timingSafeEqual } from 'node:crypto';
import { accessOf, disclose, DISCLOSED_KEYS } from '@comun/core/disclosure';
import type { Certificate } from '../../../domain/entities/certificate.js';
import type { CertificateRepository } from '../../ports/certificate.repository.js';

/** El certificado, si quien pregunta demuestra que conoce su CSV y su DNI o NIE. Que no exista se responde igual. */
export const openCertificate = async (
    certificates: CertificateRepository,
    organization: string,
    documentId: string,
    access: string,
): Promise<Certificate | null> => {
    const found = await certificates.find(organization, documentId);
    const code = found?.fields.find(({ key }) => key === 'dni_code');
    if (!code) return null;
    const [expected, given] = [accessOf(code.value), access].map((text) => Buffer.from(text));
    return expected.length === given.length && timingSafeEqual(expected, given) ? found : null;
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
