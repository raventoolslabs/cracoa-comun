import pg from 'pg';
import { ItemRepository } from '../../../app/ports/item.repository.js';
import { Item } from '../../../domain/entities/item.js';

interface ItemRow {
    id: string;
    organization: string;
    title: string;
    notes: string;
    created_by: string;
    created_at: Date;
}

const toItem = (row: ItemRow): Item => ({
    id: row.id,
    organization: row.organization,
    title: row.title,
    notes: row.notes,
    createdBy: row.created_by,
    createdAt: row.created_at,
});

// Todo filtra por organización: los datos de una no se ven desde otra.
export class PgItemRepository implements ItemRepository {
    constructor(private pool: pg.Pool) {}

    async list(organization: string): Promise<Item[]> {
        const { rows } = await this.pool.query<ItemRow>(
            `SELECT id, organization, title, notes, created_by, created_at
               FROM app_comun.item WHERE organization = $1 ORDER BY created_at DESC LIMIT 200`,
            [organization],
        );
        return rows.map(toItem);
    }

    async create(item: Item): Promise<void> {
        await this.pool.query(
            `INSERT INTO app_comun.item (id, organization, title, notes, created_by, created_at)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [item.id, item.organization, item.title, item.notes, item.createdBy, item.createdAt],
        );
    }
}
