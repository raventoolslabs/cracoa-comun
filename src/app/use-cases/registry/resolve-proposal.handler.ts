import type { Caller } from '../../../domain/entities/caller.js';
import { ValidationError } from '../../../domain/errors.js';
import type { Chain } from '../../ports/chain.port.js';
import type { ProposalRepository } from '../../ports/proposal.repository.js';

/** La segunda firma, de otra persona, o el rechazo. */
export class ResolveProposalHandler {
    constructor(
        private readonly chain: Chain,
        private readonly proposals: ProposalRepository,
        /** Hay un cambio que anunciar. */
        private readonly onConfirmed: () => void,
    ) {}

    async execute(caller: Caller, id: number, confirmed: boolean): Promise<void> {
        if (!confirmed) {
            // Sirve también a quien la propuso para retirarla.
            await this.chain.reject(id);
            return this.proposals.resolve(id, caller, false);
        }

        // La red solo ve dos cuentas, y las dos las tiene este servidor: que sean dos personas se decide aquí.
        const record = (await this.proposals.list(caller.organization)).find((entry) => entry.id === id);
        if (!record) throw new ValidationError('No consta quién hizo esa propuesta: solo se puede rechazar.');
        if (record.proposedBy.userId === caller.userId) {
            throw new ValidationError('La propusiste tú: tiene que firmarla otra persona.');
        }
        await this.chain.confirm(id);
        await this.proposals.resolve(id, caller, true);
        this.onConfirmed();
    }
}
