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
