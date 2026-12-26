import { CONFIGURATION_ID, type CredentialOffer, PRE_AUTHORIZED_CODE } from '@comun/core/issuance';
import type { Resident } from '../../../domain/entities/certificate.js';
import { ValidationError } from '../../../domain/errors.js';
import { type IssuanceDeps, readyIssuer } from './issuer.js';

export class CreateOfferHandler {
    constructor(private readonly deps: IssuanceDeps) {}

    /** Con el código de quien se ha identificado y el secreto del navegador que empezó: hacen falta los dos. */
    async execute(code: string, browser: string | undefined): Promise<{ resident: Resident; offer: CredentialOffer }> {
        const { residents, identification, offers, issuerUrl } = this.deps;
        const identified = identification.identified.take(code);
        const resident = identified && (await residents.find(identified.idNumber));
        if (!resident || identified.browser !== browser) throw new ValidationError('Hay que identificarse otra vez.');
        // Mejor saberlo ahora que con la cartera ya abierta.
        await readyIssuer(this.deps);

        const offer = {
            credential_issuer: issuerUrl,
            credential_configuration_ids: [CONFIGURATION_ID],
            grants: { [PRE_AUTHORIZED_CODE]: { 'pre-authorized_code': offers.issue(resident.idNumber) } },
        };
        return { resident, offer };
    }
}
