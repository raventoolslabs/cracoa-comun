import { AUTHORITY_CONTEXT, sign } from '@comun/core/pqc';
import { type CertificateInfo, fromPem, isIssuedBy, readCertificate } from '@comun/core/x509';
import type { Caller } from '../../../domain/entities/caller.js';
import { holderProblem, type Registry } from '../../../domain/entities/registry.js';
import { ValidationError } from '../../../domain/errors.js';
import type { Chain, Hex } from '../../ports/chain.port.js';
import type { KeyStore } from '../../ports/key-store.port.js';
import type { ProposalRepository } from '../../ports/proposal.repository.js';
import { findOrganism, freeAccount, openKeyOf, publicKeyOf } from './certification.js';
import { isEssential } from './get-registry.handler.js';

export type ChangeRequest =
    | { type: 'accept'; code: string; name: string; certificate: string }
    | { type: 'set-key'; code: string; certificate: string }
    | { type: 'remove'; code: string };

const hex = (bytes: Uint8Array): Hex => `0x${Buffer.from(bytes).toString('hex')}`;

/** La primera de las dos firmas que cambian la lista de entidades certificadoras. */
export class ProposeChangeHandler {
    constructor(
        private readonly chain: Chain,
        private readonly keys: KeyStore,
        private readonly proposals: ProposalRepository,
    ) {}

    async execute(caller: Caller, request: ChangeRequest): Promise<{ id: number }> {
        const { code } = request;
        const [registry, pending] = await Promise.all([this.chain.registry(), this.chain.pendingProposals()]);
        // Dos a la vez sobre la misma: la segunda se decidiría sin saber cómo acaba la primera.
        if (pending.some(({ change }) => change.code === code)) {
            throw new ValidationError('Ya hay un cambio pendiente de firmar para esa entidad.');
        }

        const id = await this.chain.propose(await this.changeOf(request, registry));
        await this.proposals.create(id, caller);
        return { id };
    }

    private async changeOf(request: ChangeRequest, registry: Registry) {
        const { type, code } = request;
        const current = registry.authorities.find((entry) => entry.code === code);

        if (type === 'accept') {
            const name = request.name.trim();
            const problem = holderProblem({ code, name });
            if (problem) throw new ValidationError(problem);
            if (current) throw new ValidationError('Esa entidad ya está en el registro.');
            const { der, info } = this.read(request.certificate, code);
            if (info.subject.name !== name) {
                throw new ValidationError(`El certificado es de «${info.subject.name}», no de «${name}».`);
            }
            const account = await freeAccount(registry, this.chain, this.keys);
            const endorsement = await this.endorse(der, registry);
            return { type, code, name, account, certificate: hex(der), endorsement } as const;
        }

        if (!current || current.removedAt !== 0n) throw new ValidationError('Esa entidad no está de alta.');
        if (type === 'remove') {
            if (isEssential(code, registry)) {
                throw new ValidationError(
                    'Certifica al registrador o al boletín: sin ella no se podría publicar nada.',
                );
            }
            return { type, code } as const;
        }

        const { der, info } = this.read(request.certificate, code);
        if (Buffer.from(info.publicKey).equals(publicKeyOf(openKeyOf(current.keys)) ?? new Uint8Array())) {
            throw new ValidationError('Ese certificado es el de la clave que ya tiene.');
        }
        return { type, code, certificate: hex(der), endorsement: await this.endorse(der, registry) } as const;
    }

    private read(pem: string, code: string): { der: Uint8Array; info: CertificateInfo } {
        const der = fromPem(pem);
        const info = der && readCertificate(der);
        if (!info) throw new ValidationError('El archivo no es un certificado ML-DSA-65 en formato PEM.');
        // Firmado con su propia clave: prueba que la entidad la controla.
        if (!info.isAuthority || !isIssuedBy(der, der)) {
            throw new ValidationError('El certificado no es de una entidad certificadora.');
        }
        if (info.subject.code !== code) {
            throw new ValidationError(`El certificado es de ${info.subject.code}, no de ${code}.`);
        }
        const now = new Date();
        if (now < info.notBefore || now > info.notAfter) throw new ValidationError('El certificado no está en vigor.');
        return { der, info };
    }

    /** El registrador firma la inscripción. Solo vale si se confirma, porque va dentro de la propuesta. */
    private async endorse(der: Uint8Array, registry: Registry): Promise<Hex> {
        const { organism } = findOrganism(registry, registry.registrar);
        const publicKey = publicKeyOf(openKeyOf(organism.keys));
        if (!publicKey) throw new ValidationError('El registrador no tiene una clave en vigor: créale una antes.');
        const pair = await this.keys.keyPair(publicKey);
        if (!pair) throw new ValidationError('Este servidor no tiene la clave del registrador.');
        return hex(sign(der, pair.secretKey, { context: AUTHORITY_CONTEXT }));
    }
}
