import { generateCsv } from '@comun/core/csv';
import { readProof } from '@comun/core/issuance';
import { ROOT_CONTEXT, sign } from '@comun/core/pqc';
import { type Certificate, newCertificate } from '../../../domain/entities/certificate.js';
import { IssuanceError } from '../../../domain/errors.js';
import { type IssuanceDeps, readyIssuer } from './issuer.js';

const MAX_WAITING = 20;

/** Lo que solo recibe la persona: el CSV y el PDF no se guardan. */
export interface Delivery {
    certificate: Certificate;
    organism: { code: string; name: string };
    csv: string;
    pdf: Uint8Array;
}

export class IssueCertificateHandler {
    private last: Promise<unknown> = Promise.resolve();
    private waiting = 0;

    constructor(private readonly deps: IssuanceDeps) {}

    async execute({ token, proof }: { token: string; proof: string }): Promise<Delivery> {
        const { tokens, nonces, issuerUrl } = this.deps;
        if (!tokens.has(token)) throw new IssuanceError('invalid_token');
        if (this.waiting >= MAX_WAITING) throw new IssuanceError('temporarily_unavailable', 'Too many requests');

        // Si falla la prueba, el token sigue valiendo: la cartera pide otro nonce y lo intenta de nuevo.
        const holder = readProof(proof, issuerUrl);
        if (!holder) throw new IssuanceError('invalid_proof');
        if (!nonces.take(holder.nonce)) throw new IssuanceError('invalid_nonce');

        const idNumber = tokens.take(token)!;
        // De uno en uno: cada código de DNI ocupa 64 MiB.
        this.waiting++;
        const turn = this.last.then(() => this.issue(idNumber, holder)).finally(() => this.waiting--);
        this.last = turn.catch(() => {});
        return turn;
    }

    private async issue(idNumber: string, holder: { publicKey: Uint8Array; nonce: string }): Promise<Delivery> {
        const { organization, residents, certificates, printer } = this.deps;
        const resident = await residents.find(idNumber);
        if (!resident) throw new IssuanceError('temporarily_unavailable', 'The resident is gone');
        const { code, name, secretKey } = await readyIssuer(this.deps);

        const csv = generateCsv();
        const unsigned = await newCertificate(resident, { csv, holder, now: new Date(), organization, organism: code });
        const certificate = { ...unsigned, signature: sign(unsigned.root, secretKey, { context: ROOT_CONTEXT }) };
        const { capturedOn, expiresAt } = certificate;
        const pdf = await printer.print({ resident, issuer: name, csv, capturedOn, expiresAt });
        await certificates.create(certificate);
        return { certificate, organism: { code, name }, csv, pdf };
    }
}
