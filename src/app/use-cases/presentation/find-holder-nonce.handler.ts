import { sameText } from '../verification/disclose-certificate.handler.js';
import type { PresentationDeps } from './presentation.js';

/** El nonce con el que se pidió un certificado, para quien sabe su CSV. No dice si no existe o si es de los antiguos. */
export class FindHolderNonceHandler {
    constructor(private readonly deps: Pick<PresentationDeps, 'certificates' | 'organization'>) {}

    async execute(documentId: string, access: string): Promise<string | null> {
        const found = await this.deps.certificates.find(this.deps.organization, documentId);
        return found?.holder && sameText(found.holder.access, access) ? found.holder.nonce : null;
    }
}
