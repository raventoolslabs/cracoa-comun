import { Chain } from '../../ports/chain.port.js';
import { KeyStore } from '../../ports/key-store.port.js';

export interface RegistryStatus {
    blockNumber: number;
    /** A quién le falta la cuenta o la clave de firma en este servidor: no podría escribir o firmar. */
    missingKeys: { code: string; key: 'account' | 'signature' }[];
}

export class GetStatusHandler {
    constructor(
        private readonly chain: Chain,
        private readonly keys: KeyStore,
    ) {}

    async execute(): Promise<RegistryStatus> {
        const missingKeys: RegistryStatus['missingKeys'] = [];
        for (const { code, account, publicKey } of await this.chain.keyHolders()) {
            if (!(await this.keys.hasAccount(account))) missingKeys.push({ code, key: 'account' });
            if (publicKey && !(await this.keys.keyPair(publicKey))) missingKeys.push({ code, key: 'signature' });
        }
        return { blockNumber: Number(await this.chain.blockNumber()), missingKeys };
    }
}
