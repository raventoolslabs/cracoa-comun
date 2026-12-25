import pg from 'pg';
import type {
    AnnouncementRepository,
    AnnouncementSummary,
    Completion,
} from '../../../app/ports/announcement.repository.js';
import type { Announcement, AnnouncementContent } from '../../../domain/entities/announcement.js';

interface SummaryRow {
    document_id: string;
    organization: string;
    source: string;
    number: number;
    captured_on: number;
    csv: string;
    content: AnnouncementContent;
    registered_at: Date | null;
    anchored_at: Date | null;
}

interface AnnouncementRow extends SummaryRow {
    pdf: Buffer;
    signature: Buffer | null;
    proof: Buffer | null;
    block_header: Buffer | null;
}

const SUMMARY = 'document_id, organization, source, number, captured_on, csv, content, registered_at, anchored_at';
const ALL = `${SUMMARY}, pdf, signature, proof, block_header`;

const toSummary = (row: SummaryRow): AnnouncementSummary => ({
    ...row.content,
    documentId: row.document_id,
    organization: row.organization,
    source: row.source,
    number: row.number,
    capturedOn: row.captured_on,
    csv: row.csv,
    registeredAt: row.registered_at,
    anchoredAt: row.anchored_at,
});

const bytes = (value: Buffer | null) => value && new Uint8Array(value);

const toAnnouncement = (row: AnnouncementRow): Announcement => ({
    ...toSummary(row),
    pdf: new Uint8Array(row.pdf),
    signature: bytes(row.signature),
    proof: bytes(row.proof),
    blockHeader: bytes(row.block_header),
});

export class PgAnnouncementRepository implements AnnouncementRepository {
    constructor(private readonly pool: pg.Pool) {}

    // ponytail: los 200 últimos; se pagina cuando haya más.
    async list(organization: string): Promise<AnnouncementSummary[]> {
        const { rows } = await this.pool.query<SummaryRow>(
            `SELECT ${SUMMARY} FROM app_comun.announcement WHERE organization = $1
              ORDER BY captured_on DESC, number DESC LIMIT 200`,
            [organization],
        );
        return rows.map(toSummary);
    }

    async find(organization: string, documentId: string): Promise<Announcement | null> {
        const { rows } = await this.pool.query<AnnouncementRow>(
            `SELECT ${ALL} FROM app_comun.announcement WHERE organization = $1 AND document_id = $2`,
            [organization, documentId],
        );
        return rows[0] ? toAnnouncement(rows[0]) : null;
    }

    async sources(organization: string): Promise<Set<string>> {
        const { rows } = await this.pool.query<{ source: string }>(
            'SELECT source FROM app_comun.announcement WHERE organization = $1',
            [organization],
        );
        return new Set(rows.map(({ source }) => source));
    }

    async nextNumber(organization: string, year: number): Promise<number> {
        const { rows } = await this.pool.query<{ next: number }>(
            `SELECT COALESCE(MAX(number), 0) + 1 AS next FROM app_comun.announcement
              WHERE organization = $1 AND captured_on / 10000 = $2`,
            [organization, year],
        );
        return rows[0].next;
    }

    async unfinished(organization: string): Promise<Announcement[]> {
        const { rows } = await this.pool.query<AnnouncementRow>(
            `SELECT ${ALL} FROM app_comun.announcement
              WHERE organization = $1 AND (registered_at IS NULL OR block_header IS NULL)
              ORDER BY captured_on, number`,
            [organization],
        );
        return rows.map(toAnnouncement);
    }

    async create({ title, summary, body, fingerprints, ...announcement }: Announcement): Promise<void> {
        await this.pool.query(
            `INSERT INTO app_comun.announcement
                 (document_id, organization, source, number, captured_on, csv, content, pdf)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
                announcement.documentId,
                announcement.organization,
                announcement.source,
                announcement.number,
                announcement.capturedOn,
                announcement.csv,
                JSON.stringify({ title, summary, body, fingerprints }),
                announcement.pdf,
            ],
        );
    }

    async complete({ organization, documentId }: Announcement, done: Completion): Promise<void> {
        await this.pool.query(
            `UPDATE app_comun.announcement
                SET signature = COALESCE($3, signature), registered_at = COALESCE($4, registered_at),
                    proof = COALESCE($5, proof), block_header = COALESCE($6, block_header),
                    anchored_at = COALESCE($7, anchored_at)
              WHERE organization = $1 AND document_id = $2`,
            [
                organization,
                documentId,
                done.signature,
                done.registeredAt,
                done.proof,
                done.blockHeader,
                done.anchoredAt,
            ],
        );
    }
}
