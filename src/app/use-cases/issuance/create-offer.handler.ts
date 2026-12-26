import { CONFIGURATION_ID, type CredentialOffer, PRE_AUTHORIZED_CODE } from '@comun/core/issuance';
import { ValidationError } from '../../../domain/errors.js';
import { type IssuanceDeps, readyIssuer } from './issuer.js';

/** Recibe una identidad ya comprobada: hoy la elige quien pide; con Cl@ve solo cambia la ruta que la obtiene. */
export class CreateOfferHandler {
    constructor(private readonly deps: IssuanceDeps) {}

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
