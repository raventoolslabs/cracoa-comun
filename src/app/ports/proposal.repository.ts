import type { Caller } from '../../domain/entities/caller.js';

/** Quién firmó cada propuesta. La red solo conoce las dos cuentas del registro, no a las personas. */
export interface ProposalRecord {
    /** El número de la propuesta en la red. */
    id: number;
    proposedBy: { userId: string; name: string };
    proposedAt: Date;
}

export interface ProposalRepository {
    list(organization: string): Promise<ProposalRecord[]>;
    create(id: number, caller: Caller): Promise<void>;
    resolve(id: number, caller: Caller, confirmed: boolean): Promise<void>;
}
