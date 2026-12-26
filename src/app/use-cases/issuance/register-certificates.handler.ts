import { ROOT_CONTEXT, sign, verify } from '@comun/core/pqc';
import type { Certificate } from '../../../domain/entities/certificate.js';
import type { SigningCertificate } from '../../../domain/entities/signing-certificate.js';
import { revokeOnChain } from '../signature/signing.js';
import { type IssuanceDeps, readyIssuer } from './issuer.js';

const BATCH = 100;

/** Lleva a la red, juntos, los certificados pendientes. Se puede repetir: lo que ya está no se registra otra vez. */
export class RegisterCertificatesHandler {
    constructor(
        private readonly deps: Pick<
            IssuanceDeps,
            'organization' | 'issuer' | 'chain' | 'keys' | 'certificates' | 'signings'
        >,
    ) {}

    async execute(): Promise<void> {
        const { certificates, chain, organization } = this.deps;
        const pending: Certificate[] = [];
        for (const certificate of await certificates.unregistered(organization, new Date(), BATCH)) {
            // Pudo registrarse justo antes de una caída.
            if (!(await this.finish(certificate))) pending.push(certificate);
        }
        const signings = await this.pendingSignings(BATCH - pending.length);
        if (pending.length + signings.length === 0) return;

        const { account, publicKey, secretKey } = await readyIssuer(this.deps);
        for (const certificate of pending) {
            // Vale la clave en vigor cuando se registra, y puede haber cambiado desde que se emitió.
            if (verify(certificate.signature, certificate.root, publicKey, ROOT_CONTEXT)) continue;
            const signature = sign(certificate.root, secretKey, { context: ROOT_CONTEXT });
            await certificates.complete(certificate, { signature });
        }
        await chain.registerCertificates(account, [...pending, ...signings]);
        for (const certificate of pending) await this.finish(certificate);
    }

    /** Los certificados de firma, en el mismo lote. Los registrados se apuntan en el siguiente repaso. */
    private async pendingSignings(limit: number): Promise<SigningCertificate[]> {
        const { signings, chain, organization } = this.deps;
        const pending: SigningCertificate[] = [];
        for (const signing of await signings.unregistered(organization, new Date(), limit)) {
            const registeredAt = await chain.registeredAt(signing.documentId);
            if (!registeredAt) {
                if (!signing.revokedAt) pending.push(signing);
                continue;
            }
            // Se anuló cuando ya iba de camino a la red.
            if (signing.revokedAt) await revokeOnChain(chain, signing.documentId);
            await signings.complete(signing, { registeredAt });
        }
        return pending;
    }

    private async finish(certificate: Certificate): Promise<boolean> {
        const registeredAt = await this.deps.chain.registeredAt(certificate.documentId);
        if (registeredAt) await this.deps.certificates.complete(certificate, { registeredAt });
        return registeredAt !== null;
    }
}
