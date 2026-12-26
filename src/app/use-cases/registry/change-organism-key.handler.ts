import type { Chain } from '../../ports/chain.port.js';
import type { KeyStore } from '../../ports/key-store.port.js';
import { certifyNewKey, findOrganism, isTimestamper } from './certification.js';

/** Una clave nueva; la anterior se cierra, pero lo que firmó se sigue comprobando. */
export class ChangeOrganismKeyHandler {
    constructor(
        private readonly chain: Chain,
        private readonly keys: KeyStore,
    ) {}

    async execute(code: string): Promise<void> {
        const { organism, authority } = findOrganism(await this.chain.registry(), code);
        const certificate = await certifyNewKey(organism, authority, this.keys, isTimestamper(organism));
        await this.chain.setOrganismKey(authority.account, code, certificate);
    }
}
