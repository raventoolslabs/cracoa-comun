import { disclose, PRESENTED_KEYS } from '@comun/core/disclosure';
import { linkIdOf, readPresentation } from '@comun/core/issuance';
import { fingerprintOf } from '@comun/core/x509';
import { LinkExpiredError, ValidationError } from '../../../domain/errors.js';
import type { PresentationDeps } from './presentation.js';

/** Deja la respuesta en el enlace, si la firma quien pidió el certificado. */
export class AnswerLinkHandler {
    constructor(private readonly deps: PresentationDeps) {}

    /** false, si el certificado no existe o no es de quien contesta. */
    async execute(id: string, proof: string): Promise<boolean> {
        const { certificates, organization, issuerUrl, links, answers } = this.deps;
        const holder = readPresentation(proof, issuerUrl);
        if (!holder || linkIdOf(holder.nonce) !== id) throw new ValidationError('The proof is not for this link');
        if (!links.has(id)) throw new LinkExpiredError();

        const found = await certificates.find(organization, holder.document);
        const key = found?.fields.find((field) => field.key === 'holder_key')?.value;
        if (!found || key !== fingerprintOf(holder.publicKey)) return false;

        // Una por enlace, también si llegan dos a la vez.
        if (!links.take(id)) throw new LinkExpiredError();
        answers.issue({ disclosures: disclose(found.fields, PRESENTED_KEYS), signature: found.signature, proof }, id);
        return true;
    }
}
