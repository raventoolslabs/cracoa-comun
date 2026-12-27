-- Se ejecuta en cada arranque: todo idempotente. Las tablas viven en el esquema propio de la app, que solo su rol puede
-- usar. organization y los usuarios son ids de Cracoa: sin clave foránea, porque son de otro esquema.

-- Quién firmó cada propuesta de cambio en las entidades certificadoras: en la red solo consta la cuenta.
CREATE TABLE IF NOT EXISTS app_comun.proposal (
    organization VARCHAR(40) NOT NULL,
    id INTEGER NOT NULL,
    proposed_by VARCHAR(40) NOT NULL,
    proposed_by_name VARCHAR(200) NOT NULL,
    proposed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    confirmed BOOLEAN,
    resolved_by VARCHAR(40),
    resolved_by_name VARCHAR(200),
    resolved_at TIMESTAMPTZ,
    PRIMARY KEY (organization, id)
);

-- El boletín. Se crea con su PDF, que ya no cambia; la firma y el registro en la red llegan después.
CREATE TABLE IF NOT EXISTS app_comun.announcement (
    document_id CHAR(30) PRIMARY KEY,
    organization VARCHAR(40) NOT NULL,
    source VARCHAR(40) NOT NULL,
    number INTEGER NOT NULL,
    captured_on INTEGER NOT NULL,
    csv CHAR(28) NOT NULL,
    content JSONB NOT NULL,
    pdf BYTEA NOT NULL,
    signature BYTEA,
    registered_at TIMESTAMPTZ
);

-- El sello de fecha externo, que ya no se usa.
ALTER TABLE app_comun.announcement
    DROP COLUMN IF EXISTS proof,
    DROP COLUMN IF EXISTS block_header,
    DROP COLUMN IF EXISTS anchored_at;

CREATE UNIQUE INDEX IF NOT EXISTS idx_announcement_source ON app_comun.announcement (organization, source);
CREATE UNIQUE INDEX IF NOT EXISTS idx_announcement_number
    ON app_comun.announcement (organization, (captured_on / 10000), number);

-- Los certificados emitidos. El CSV y el PDF solo los tiene la persona, y del DNI o NIE solo queda su código, que no se
-- puede probar sin el CSV: un volcado de esta tabla no sirve para comprobar ninguno. Del nombre y el domicilio, solo su hoja.
CREATE TABLE IF NOT EXISTS app_comun.certificate (
    document_id CHAR(30) PRIMARY KEY,
    organization VARCHAR(40) NOT NULL,
    organism CHAR(9) NOT NULL,
    captured_on INTEGER NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    fields JSONB NOT NULL,
    root BYTEA NOT NULL,
    signature BYTEA NOT NULL,
    registered_at TIMESTAMPTZ
);

-- Para demostrarlo sin dar el DNI: el nonce con el que se pidió, que solo se da a quien sabe el CSV. Vacíos en los antiguos.
ALTER TABLE app_comun.certificate
    ADD COLUMN IF NOT EXISTS holder_nonce VARCHAR(100),
    ADD COLUMN IF NOT EXISTS holder_access CHAR(64);

CREATE INDEX IF NOT EXISTS idx_certificate_unregistered
    ON app_comun.certificate (organization, document_id) WHERE registered_at IS NULL;

-- Los certificados con los que las personas firman documentos. El X.509 y su clave solo los tiene la cartera; el DNI o NIE
-- hace falta para anularlos sin ella, y no se escribe en los registros.
CREATE TABLE IF NOT EXISTS app_comun.signing_certificate (
    document_id CHAR(30) PRIMARY KEY,
    organization VARCHAR(40) NOT NULL,
    id_number CHAR(9) NOT NULL,
    captured_on INTEGER NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    root BYTEA NOT NULL,
    registered_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ
);

-- Una firma por persona.
CREATE UNIQUE INDEX IF NOT EXISTS idx_signing_certificate_person
    ON app_comun.signing_certificate (organization, id_number) WHERE revoked_at IS NULL;

-- El DNI o NIE se borra cuando ya no hace falta: al anularla, y al arrancar si ha caducado.
ALTER TABLE app_comun.signing_certificate ALTER COLUMN id_number DROP NOT NULL;
UPDATE app_comun.signing_certificate SET id_number = NULL
 WHERE id_number IS NOT NULL AND (revoked_at IS NOT NULL OR expires_at < CURRENT_TIMESTAMP);
