-- Se ejecuta en cada arranque: todo idempotente. Las tablas viven en el esquema propio de la app, que solo su rol puede
-- usar. organization y created_by son ids de Cracoa: sin clave foránea, porque son de otro esquema.
CREATE TABLE IF NOT EXISTS app_comun.item (
    id VARCHAR(40) PRIMARY KEY,
    organization VARCHAR(40) NOT NULL,
    title VARCHAR(200) NOT NULL,
    notes VARCHAR(2000) NOT NULL DEFAULT '',
    created_by VARCHAR(40) NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_item_organization ON app_comun.item (organization, created_at DESC);

-- El boletín. Se crea con su PDF, que ya no cambia; la firma, el registro en la red y el sello de fecha llegan después.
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
    registered_at TIMESTAMPTZ,
    proof BYTEA,
    block_header BYTEA,
    anchored_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_announcement_source ON app_comun.announcement (organization, source);
CREATE UNIQUE INDEX IF NOT EXISTS idx_announcement_number
    ON app_comun.announcement (organization, (captured_on / 10000), number);
