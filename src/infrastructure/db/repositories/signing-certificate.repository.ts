import pg from 'pg';
import type { SigningCertificateRepository } from '../../../app/ports/signing-certificate.repository.js';
import type { SigningCertificate } from '../../../domain/entities/signing-certificate.js';

interface SigningCertificateRow {
    document_id: string;
    organization: string;
    id_number: string | null;
    captured_on: number;
    expires_at: Date;
    root: Buffer;
    registered_at: Date | null;
    revoked_at: Date | null;
}

const COLUMNS = 'document_id, organization, id_number, captured_on, expires_at, root, registered_at, revoked_at';

const toCertificate = (row: SigningCertificateRow): SigningCertificate => ({
    documentId: row.document_id,
    organization: row.organization,
    idNumber: row.id_number,
    capturedOn: row.captured_on,
    expiresAt: row.expires_at,
    root: new Uint8Array(row.root),
    registeredAt: row.registered_at,
    revokedAt: row.revoked_at,
});

export class PgSigningCertificateRepository implements SigningCertificateRepository {
    constructor(private readonly pool: pg.Pool) {}

    async create(certificate: SigningCertificate): Promise<void> {
        const { documentId, organization, idNumber, capturedOn, expiresAt, root } = certificate;
        const { rowCount } = await this.pool.query(
            `INSERT INTO app_comun.signing_certificate
                 (document_id, organization, id_number, captured_on, expires_at, root)
             VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
            [documentId, organization, idNumber, capturedOn, expiresAt, root],
        );
        // El error de Postgres llevaría el DNI a los registros.
        if (rowCount === 0) throw new Error('This person already has a signing certificate');
    }

    async current(organization: string, idNumber: string): Promise<SigningCertificate | null> {
        const { rows } = await this.pool.query<SigningCertificateRow>(
            `SELECT ${COLUMNS} FROM app_comun.signing_certificate
              WHERE organization = $1 AND id_number = $2 AND revoked_at IS NULL`,
            [organization, idNumber],
        );
        return rows.length > 0 ? toCertificate(rows[0]) : null;
    }

    async unregistered(organization: string, now: Date, limit: number): Promise<SigningCertificate[]> {
        const { rows } = await this.pool.query<SigningCertificateRow>(
            `SELECT ${COLUMNS} FROM app_comun.signing_certificate
              WHERE organization = $1 AND registered_at IS NULL AND expires_at > $2
                AND (revoked_at IS NULL OR revoked_at > $2::timestamptz - INTERVAL '1 hour')
              ORDER BY document_id LIMIT $3`,
            [organization, now, limit],
        );
        return rows.map(toCertificate);
    }

    async complete(
        { organization, documentId }: SigningCertificate,
        done: Partial<Pick<SigningCertificate, 'registeredAt' | 'revokedAt'>>,
    ): Promise<void> {
        await this.pool.query(
            `UPDATE app_comun.signing_certificate
                SET registered_at = COALESCE($3, registered_at), revoked_at = COALESCE($4, revoked_at),
                    id_number = CASE WHEN $4::timestamptz IS NULL THEN id_number END
              WHERE organization = $1 AND document_id = $2`,
            [organization, documentId, done.registeredAt, done.revokedAt],
        );
    }
}
