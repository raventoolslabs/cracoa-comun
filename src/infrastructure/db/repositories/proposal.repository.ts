import pg from 'pg';
import type { ProposalRecord, ProposalRepository } from '../../../app/ports/proposal.repository.js';
import type { Caller } from '../../../domain/entities/caller.js';

interface ProposalRow {
    id: number;
    proposed_by: string;
    proposed_by_name: string;
    proposed_at: Date;
}

export class PgProposalRepository implements ProposalRepository {
    constructor(private readonly pool: pg.Pool) {}

    async list(organization: string): Promise<ProposalRecord[]> {
        const { rows } = await this.pool.query<ProposalRow>(
            `SELECT id, proposed_by, proposed_by_name, proposed_at FROM app_comun.proposal
              WHERE organization = $1 AND confirmed IS NULL`,
            [organization],
        );
        return rows.map((row) => ({
            id: row.id,
            proposedBy: { userId: row.proposed_by, name: row.proposed_by_name },
            proposedAt: row.proposed_at,
        }));
    }

    async create(id: number, { organization, userId, name }: Caller): Promise<void> {
        await this.pool.query(
            // La red da el número: si ya había una fila, es de una red anterior y no puede decidir quién firma ahora.
            `INSERT INTO app_comun.proposal (organization, id, proposed_by, proposed_by_name)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (organization, id) DO UPDATE
                SET proposed_by = $3, proposed_by_name = $4, proposed_at = CURRENT_TIMESTAMP,
                    confirmed = NULL, resolved_by = NULL, resolved_by_name = NULL, resolved_at = NULL`,
            [organization, id, userId, name.slice(0, 200)],
        );
    }

    async resolve(id: number, { organization, userId, name }: Caller, confirmed: boolean): Promise<void> {
        await this.pool.query(
            `UPDATE app_comun.proposal
                SET confirmed = $3, resolved_by = $4, resolved_by_name = $5, resolved_at = CURRENT_TIMESTAMP
              WHERE organization = $1 AND id = $2`,
            [organization, id, confirmed, userId, name.slice(0, 200)],
        );
    }
}
