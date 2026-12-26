import { CERTIFICATES } from '../../../domain/entities/registry.js';
import { IssuanceError } from '../../../domain/errors.js';
import type { CertificatePrinter } from '../../ports/certificate-printer.port.js';
import type { CertificateRepository } from '../../ports/certificate.repository.js';
import type { Chain } from '../../ports/chain.port.js';
import type { KeyStore } from '../../ports/key-store.port.js';
import type { OneTimeStore } from '../../ports/one-time-store.port.js';
import type { Residents } from '../../ports/residents.port.js';
import type { Identification } from '../identification/identification.js';
import { openKeyOf, publicKeyOf } from '../registry/certification.js';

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
    printer: CertificatePrinter;
    /** null, si no está configurado Cl@ve. */
    identification: Identification | null;
    /** Los de las ofertas y los de acceso guardan el DNI o NIE de quien pide. */
    offers: OneTimeStore<string>;
    tokens: OneTimeStore<string>;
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
    return { code: organism.code, name: organism.name, account: organism.account, ...pair };
};
