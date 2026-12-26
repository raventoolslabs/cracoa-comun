import { CONFIGURATION_ID, type CredentialOffer, PRE_AUTHORIZED_CODE } from '@comun/core/issuance';
import type { Resident } from '../../../domain/entities/certificate.js';
import { ValidationError } from '../../../domain/errors.js';
import { type IssuanceDeps, readyIssuer } from './issuer.js';

/** Recibe una identidad ya comprobada. */
export class CreateOfferHandler {
    constructor(private readonly deps: IssuanceDeps) {}

    /** Con el código de quien se ha identificado y el secreto del navegador que empezó: hacen falta los dos. */
    async identified(
        code: string,
        browser: string | undefined,
    ): Promise<{ resident: Resident; offer: CredentialOffer }> {
        const { residents, identification } = this.deps;
        const identified = identification?.identified.take(code);
        const resident = identified && (await residents.find(identified.idNumber));
        if (!resident || identified.browser !== browser) throw new ValidationError('Hay que identificarse otra vez.');
        return { resident, offer: await this.execute(resident.idNumber) };
    }

    async execute(idNumber: string): Promise<CredentialOffer> {
        const { residents, offers, issuerUrl } = this.deps;
        if (!(await residents.find(idNumber))) throw new ValidationError('Esa persona no está en el padrón.');
        // Mejor saberlo ahora que con la cartera ya abierta.
        await readyIssuer(this.deps);

        return {
            credential_issuer: issuerUrl,
            credential_configuration_ids: [CONFIGURATION_ID],
            grants: { [PRE_AUTHORIZED_CODE]: { 'pre-authorized_code': offers.issue(idNumber) } },
        };
    }
}
