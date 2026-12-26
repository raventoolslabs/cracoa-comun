import { SIGNATURE_ID } from '@comun/core/issuance';
import { dayOf } from '@comun/core/residence';
import { signingEntry } from '@comun/core/signing';
import { issueCertificate } from '@comun/core/x509';
import { signingExpiryOf } from '../../../domain/entities/signing-certificate.js';
import { IssuanceError } from '../../../domain/errors.js';
import { type IssuanceDeps, redeemToken } from '../issuance/issuer.js';
import { BACKDATE_MS } from '../registry/certification.js';
import { readyCertifier, revokeSigning } from './signing.js';

export class IssueSignatureHandler {
    constructor(private readonly deps: IssuanceDeps) {}

    /** El X.509 de una clave que solo tiene la cartera. Anula el anterior: cada persona tiene uno. */
    async execute(request: { token: string; proof: string }): Promise<Uint8Array> {
        const { organization, residents, signings } = this.deps;
        const { idNumber, holder } = redeemToken(this.deps, SIGNATURE_ID, request);
        const resident = await residents.find(idNumber);
        if (!resident) throw new IssuanceError('temporarily_unavailable', 'The resident is gone');
        const issuer = await readyCertifier(this.deps);

        const capturedOn = dayOf(new Date());
        const expiresAt = signingExpiryOf(capturedOn);
        const certificate = issueCertificate({
            subject: { idNumber, name: resident.name },
            publicKey: holder.publicKey,
            issuer,
            notBefore: new Date(Date.now() - BACKDATE_MS),
            notAfter: expiresAt,
        });

        const previous = await signings.current(organization, idNumber);
        if (previous) await revokeSigning(this.deps, previous);
        await signings.create({
            ...signingEntry(certificate)!,
            organization,
            idNumber,
            capturedOn,
            expiresAt,
            registeredAt: null,
            revokedAt: null,
        });
        return certificate;
    }
}
