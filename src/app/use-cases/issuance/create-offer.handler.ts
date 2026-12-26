import { CONFIGURATION_ID, type CredentialOffer } from '@comun/core/issuance';
import type { Resident } from '../../../domain/entities/certificate.js';
import { identifiedBy, type IssuanceDeps, offerOf, readyIssuer } from './issuer.js';

export class CreateOfferHandler {
    constructor(private readonly deps: IssuanceDeps) {}

    async execute(code: string, browser: string | undefined): Promise<{ resident: Resident; offer: CredentialOffer }> {
        const { resident } = await identifiedBy(this.deps, code, browser);
        // Mejor saberlo ahora que con la cartera ya abierta.
        await readyIssuer(this.deps);
        const offer = offerOf(this.deps, { idNumber: resident.idNumber, configuration: CONFIGURATION_ID });
        return { resident, offer };
    }
}
