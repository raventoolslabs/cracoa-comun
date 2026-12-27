import { type CredentialOffer, PRE_AUTHORIZED_CODE, readProof } from '@comun/core/issuance';
import type { Person } from '../../../domain/entities/certificate.js';
import { CERTIFICATES } from '../../../domain/entities/registry.js';
import { IssuanceError, ValidationError } from '../../../domain/errors.js';
import type { CertificatePrinter } from '../../ports/certificate-printer.port.js';
import type { CertificateRepository } from '../../ports/certificate.repository.js';
import type { Chain } from '../../ports/chain.port.js';
import type { KeyStore } from '../../ports/key-store.port.js';
import type { OneTimeStore } from '../../ports/one-time-store.port.js';
import type { Residents } from '../../ports/residents.port.js';
import type { SigningCertificateRepository } from '../../ports/signing-certificate.repository.js';
import type { Identification } from '../identification/identification.js';
import { openKeyOf, publicKeyOf } from '../registry/certification.js';

/** Quién pide y qué: lo que se ofrece para una cosa no sirve para pedir otra. */
export interface Grant {
    person: Person;
    configuration: string;
}

export interface IssuanceDeps {
    organization: string;
    /** El código del organismo que emite. */
    issuer: string;
    /** El identificador de OpenID4VCI, con el dominio público. */
    issuerUrl: string;
    chain: Chain;
    keys: KeyStore;
    residents: Residents;
    certificates: CertificateRepository;
    signings: SigningCertificateRepository;
    printer: CertificatePrinter;
    identification: Identification;
    offers: OneTimeStore<Grant>;
    tokens: OneTimeStore<Grant>;
    nonces: OneTimeStore<true>;
}

/** Quien emite, con su clave en vigor. Se comprueba lo mismo que exigirá el contrato al registrar. */
export const readyIssuer = async ({ issuer, chain, keys }: Pick<IssuanceDeps, 'issuer' | 'chain' | 'keys'>) => {
    const { organisms, authorities } = await chain.registry();
    const organism = organisms.find(({ code }) => code === issuer);
    const authority = authorities.find(({ code }) => code === organism?.authority);
    const publicKey = publicKeyOf(openKeyOf(organism?.keys ?? []));
    if (
        !organism ||
        !publicKey ||
        organism.removedAt !== 0n ||
        authority?.removedAt !== 0n ||
        !(organism.documentTypes & CERTIFICATES) ||
        !(await keys.hasAccount(organism.account))
    ) {
        throw new IssuanceError('temporarily_unavailable', `${issuer} cannot issue certificates`);
    }
    const pair = await keys.keyPair(publicKey);
    if (!pair) throw new IssuanceError('temporarily_unavailable', `No signing key in custody for ${issuer}`);
    return { code: organism.code, name: organism.name, account: organism.account, authority, ...pair };
};

/** Con el código de quien se ha identificado y el secreto del navegador que empezó: hacen falta los dos. */
export const identifiedBy = async (
    { residents, identification }: Pick<IssuanceDeps, 'residents' | 'identification'>,
    code: string,
    browser: string | undefined,
) => {
    const identified = identification.identified.take(code);
    if (!identified || identified.browser !== browser) throw new ValidationError('Hay que identificarse otra vez.');
    return { resident: await residents.find(identified.person), identified };
};

export const offerOf = (
    { offers, issuerUrl }: Pick<IssuanceDeps, 'offers' | 'issuerUrl'>,
    grant: Grant,
): CredentialOffer => ({
    credential_issuer: issuerUrl,
    credential_configuration_ids: [grant.configuration],
    grants: { [PRE_AUTHORIZED_CODE]: { 'pre-authorized_code': offers.issue(grant) } },
});

/** Gasta el token de quien prueba que tiene una clave. Si falla la prueba, sigue valiendo: la cartera pide otro nonce. */
export const redeemToken = (
    { tokens, nonces, issuerUrl }: Pick<IssuanceDeps, 'tokens' | 'nonces' | 'issuerUrl'>,
    configuration: string,
    { token, proof }: { token: string; proof: string },
) => {
    if (tokens.peek(token)?.configuration !== configuration) throw new IssuanceError('invalid_token');
    const holder = readProof(proof, issuerUrl);
    if (!holder) throw new IssuanceError('invalid_proof');
    if (!nonces.take(holder.nonce)) throw new IssuanceError('invalid_nonce');
    return { person: tokens.take(token)!.person, holder };
};
