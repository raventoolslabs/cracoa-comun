import type { CertificateKey, Field, HiddenField } from '@comun/core/disclosure';
import pg from 'pg';
import type { CertificateRepository } from '../../../app/ports/certificate.repository.js';
import type { Certificate } from '../../../domain/entities/certificate.js';

/** En base64: con la sal o, si el dato no se guarda, con su hoja. */
type KeptField = { key: CertificateKey; value: string; salt: string } | { key: CertificateKey; leaf: string };

interface CertificateRow {
    document_id: string;
    organization: string;
    organism: string;
    captured_on: number;
    expires_at: Date;
    fields: KeptField[];
    holder_nonce: string | null;
    holder_access: string | null;
    root: Buffer;
    signature: Buffer;
    registered_at: Date | null;
}

const COLUMNS =
    'document_id, organization, organism, captured_on, expires_at, fields, holder_nonce, holder_access, root, signature, registered_at';

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
const bytes = (text: string) => new Uint8Array(Buffer.from(text, 'base64'));

const toField = (field: KeptField): Field<CertificateKey> | HiddenField<CertificateKey> =>
    'leaf' in field ? { key: field.key, leaf: bytes(field.leaf) } : { ...field, salt: bytes(field.salt) };
const toKept = (field: Field<CertificateKey> | HiddenField<CertificateKey>): KeptField =>
    'leaf' in field ? { key: field.key, leaf: base64(field.leaf) } : { ...field, salt: base64(field.salt) };

const toCertificate = (row: CertificateRow): Certificate => ({
    documentId: row.document_id,
    organization: row.organization,
    organism: row.organism,
    capturedOn: row.captured_on,
    expiresAt: row.expires_at,
    fields: row.fields.map(toField),
    holder: row.holder_nonce && row.holder_access ? { nonce: row.holder_nonce, access: row.holder_access } : null,
    root: new Uint8Array(row.root),
    signature: new Uint8Array(row.signature),
    registeredAt: row.registered_at,
});

export class PgCertificateRepository implements CertificateRepository {
    constructor(private readonly pool: pg.Pool) {}

    async create(certificate: Certificate): Promise<void> {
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
                JSON.stringify(certificate.fields.map(toKept)),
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
