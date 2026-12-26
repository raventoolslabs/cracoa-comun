import type { CertificateKey } from '@comun/core/disclosure';
import pg from 'pg';
import type { CertificateRepository } from '../../../app/ports/certificate.repository.js';
import type { Certificate } from '../../../domain/entities/certificate.js';

interface CertificateRow {
    document_id: string;
    organization: string;
    organism: string;
    captured_on: number;
    expires_at: Date;
    fields: { key: CertificateKey; value: string; salt: string }[];
    holder_nonce: string | null;
    holder_access: string | null;
    root: Buffer;
    signature: Buffer;
    registered_at: Date | null;
}

const COLUMNS =
    'document_id, organization, organism, captured_on, expires_at, fields, holder_nonce, holder_access, root, signature, registered_at';

const toCertificate = (row: CertificateRow): Certificate => ({
    documentId: row.document_id,
    organization: row.organization,
    organism: row.organism,
    capturedOn: row.captured_on,
    expiresAt: row.expires_at,
    fields: row.fields.map(({ salt, ...field }) => ({ ...field, salt: new Uint8Array(Buffer.from(salt, 'base64')) })),
    holder: row.holder_nonce && row.holder_access ? { nonce: row.holder_nonce, access: row.holder_access } : null,
    root: new Uint8Array(row.root),
    signature: new Uint8Array(row.signature),
    registeredAt: row.registered_at,
});

export class PgCertificateRepository implements CertificateRepository {
    constructor(private readonly pool: pg.Pool) {}

    async create(certificate: Certificate): Promise<void> {
        const fields = certificate.fields.map(({ salt, ...field }) => ({
            ...field,
            salt: Buffer.from(salt).toString('base64'),
        }));
        await this.pool.query(
            `INSERT INTO app_comun.certificate
                 (document_id, organization, organism, captured_on, expires_at, fields, holder_nonce, holder_access, root,
                  signature)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [
                certificate.documentId,
                certificate.organization,
                certificate.organism,
                certificate.capturedOn,
                certificate.expiresAt,
                JSON.stringify(fields),
                certificate.holder?.nonce,
                certificate.holder?.access,
                certificate.root,
                certificate.signature,
            ],
        );
    }

    async find(organization: string, documentId: string): Promise<Certificate | null> {
        const { rows } = await this.pool.query<CertificateRow>(
            `SELECT ${COLUMNS} FROM app_comun.certificate WHERE organization = $1 AND document_id = $2`,
            [organization, documentId],
        );
        return rows.length > 0 ? toCertificate(rows[0]) : null;
    }

    async unregistered(organization: string, now: Date, limit: number): Promise<Certificate[]> {
        const { rows } = await this.pool.query<CertificateRow>(
            `SELECT ${COLUMNS}
               FROM app_comun.certificate
              WHERE organization = $1 AND registered_at IS NULL AND expires_at > $2
              ORDER BY document_id LIMIT $3`,
            [organization, now, limit],
        );
        return rows.map(toCertificate);
    }

    async complete(
        { organization, documentId }: Certificate,
        done: Partial<Pick<Certificate, 'signature' | 'registeredAt'>>,
    ): Promise<void> {
        await this.pool.query(
            `UPDATE app_comun.certificate
                SET signature = COALESCE($3, signature), registered_at = COALESCE($4, registered_at)
              WHERE organization = $1 AND document_id = $2`,
            [organization, documentId, done.signature, done.registeredAt],
        );
    }
}
