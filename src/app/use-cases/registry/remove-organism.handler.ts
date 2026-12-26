import { ValidationError } from '../../../domain/errors.js';
import type { Chain } from '../../ports/chain.port.js';
import { findOrganism } from './certification.js';

export class RemoveOrganismHandler {
    constructor(private readonly chain: Chain) {}

    async execute(code: string): Promise<void> {
        const registry = await this.chain.registry();
        const { authority } = findOrganism(registry, code);
        if (code === registry.registrar || code === registry.bulletin) {
            throw new ValidationError('El registro no puede funcionar sin este organismo.');
        }
        await this.chain.removeOrganism(authority.account, code);
    }
}
