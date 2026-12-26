import type { Disclosure } from '@comun/core/disclosure';
import type { CertificateRepository } from '../../ports/certificate.repository.js';
import type { OneTimeStore } from '../../ports/one-time-store.port.js';

/** Lo que recibe quien pidió la demostración. No dice de quién es el certificado. */
export interface Answer {
    disclosures: Disclosure[];
    signature: Uint8Array;
    /** La firma del reto. La comprueba otra vez quien la recibe. */
    proof: string;
}

export interface PresentationDeps {
    organization: string;
    /** A quién van dirigidas las respuestas: el identificador del emisor, con el dominio público. */
    issuerUrl: string;
    certificates: CertificateRepository;
    /** Los enlaces que esperan respuesta y las respuestas, por la huella de su reto (linkIdOf). */
    links: OneTimeStore<true>;
    answers: OneTimeStore<Answer>;
}
