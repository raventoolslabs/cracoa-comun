import { identifiedBy, type IssuanceDeps } from '../issuance/issuer.js';
import { revokeSigning } from './signing.js';

export class RevokeSignatureHandler {
    constructor(private readonly deps: IssuanceDeps) {}

    /** Con el código de OpenSignatureHandler: no hace falta la cartera ni la contraseña. */
    async execute(code: string, browser: string | undefined): Promise<void> {
        const { resident } = await identifiedBy(this.deps, code, browser);
        const current = await this.deps.signings.current(this.deps.organization, resident.idNumber);
        if (current) await revokeSigning(this.deps, current);
    }
}
