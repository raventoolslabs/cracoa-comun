import type { SigningCertificate } from '../../../domain/entities/signing-certificate.js';
import { IssuanceError, RegistryRejection } from '../../../domain/errors.js';
import type { Chain } from '../../ports/chain.port.js';
import { type IssuanceDeps, readyIssuer } from '../issuance/issuer.js';
import { signingKeysOf } from '../registry/certification.js';
import { RevokeCertificateHandler } from '../registry/revoke-certificate.handler.js';

/** Quien certifica las firmas de las personas: la entidad que certifica al organismo que las registra. */
export const readyCertifier = async (deps: Pick<IssuanceDeps, 'issuer' | 'chain' | 'keys'>) => {
    const { authority } = await readyIssuer(deps);
    const pair = await signingKeysOf(authority, deps.keys);
    if (!pair) throw new IssuanceError('temporarily_unavailable', `${authority.code} cannot certify from this server`);
    return { ...authority, ...pair };
};

export const revokeOnChain = async (chain: Chain, documentId: string): Promise<void> => {
    try {
        await new RevokeCertificateHandler(chain).execute(documentId);
    } catch (error) {
        if (!(error instanceof RegistryRejection && error.reason === 'AlreadyRevoked')) throw error;
    }
};

/** Si aún no está en la red, no llegará a estar: y si ya iba de camino, la anula RegisterCertificatesHandler. */
export const revokeSigning = async (
    { chain, signings }: Pick<IssuanceDeps, 'chain' | 'signings'>,
    certificate: SigningCertificate,
): Promise<void> => {
    if (await chain.registeredAt(certificate.documentId)) await revokeOnChain(chain, certificate.documentId);
    await signings.complete(certificate, { revokedAt: new Date() });
};
