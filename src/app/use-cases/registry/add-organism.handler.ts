import { CERTIFICATES, holderProblem } from '../../../domain/entities/registry.js';
import { ValidationError } from '../../../domain/errors.js';
import type { Chain } from '../../ports/chain.port.js';
import type { KeyStore } from '../../ports/key-store.port.js';
import { certifyNewKey, freeAccount } from './certification.js';

export class AddOrganismHandler {
    constructor(
        private readonly chain: Chain,
        private readonly keys: KeyStore,
    ) {}

    async execute(request: {
        code: string;
        name: string;
        authority: string;
        /** Emite certificados o pone la fecha a las firmas. */
        role: 'issuer' | 'timestamper';
    }): Promise<void> {
        const { code } = request;
        const name = request.name.trim();
        const problem = holderProblem({ code, name });
        if (problem) throw new ValidationError(problem);

        const registry = await this.chain.registry();
        if (registry.organisms.some((entry) => entry.code === code)) {
            throw new ValidationError('Ese código ya está en el registro.');
        }
        const authority = registry.authorities.find((entry) => entry.code === request.authority);
        if (!authority) throw new ValidationError('Elige la entidad que lo certifica.');

        const account = await freeAccount(registry, this.chain, this.keys);
        const isTimestamper = request.role === 'timestamper';
        const certificate = await certifyNewKey({ code, name }, authority, this.keys, isTimestamper);
        // Quien pone la fecha no registra documentos: el contrato no se lo permite con 0.
        const organism = { code, name, account, documentTypes: isTimestamper ? 0n : CERTIFICATES, certificate };
        await this.chain.addOrganism(authority.account, organism);
    }
}
