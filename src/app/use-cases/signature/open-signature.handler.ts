import { type CredentialOffer, SIGNATURE_ID } from '@comun/core/issuance';
import type { Resident } from '../../../domain/entities/certificate.js';
import type { SigningCertificate } from '../../../domain/entities/signing-certificate.js';
import { identifiedBy, type IssuanceDeps, offerOf } from '../issuance/issuer.js';
import { readyCertifier } from './signing.js';

export class OpenSignatureHandler {
    constructor(private readonly deps: IssuanceDeps) {}

    /** La firma que tiene quien se ha identificado, con lo que hace falta para crear otra y para anularla. */
    async execute(
        code: string,
        browser: string | undefined,
    ): Promise<{ resident: Resident; current: SigningCertificate | null; offer: CredentialOffer; revocation: string }> {
        const { organization, signings, identification } = this.deps;
        const { resident, identified } = await identifiedBy(this.deps, code, browser);
        const current = await signings.current(organization, resident.idNumber);
        // Mejor saberlo ahora que con la contraseña ya elegida. Quien tiene una firma siempre puede anularla.
        if (!current) await readyCertifier(this.deps);
        return {
            resident,
            current: current && current.expiresAt > new Date() ? current : null,
            offer: offerOf(this.deps, { idNumber: resident.idNumber, configuration: SIGNATURE_ID }),
            revocation: identification.identified.issue(identified),
        };
    }
}
