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
