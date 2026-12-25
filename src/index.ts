import { serve } from '@hono/node-server';
import { appDeps } from './api/deps.js';
import { createApp } from './api/http/hono-app.js';
import { loadConfig } from './app/config.js';
import { migrate } from './infrastructure/db/migrate.js';
import { createPool } from './infrastructure/db/pool.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl);

await migrate(pool);
serve({ fetch: createApp(appDeps(config, pool)).fetch, port: config.port, hostname: '0.0.0.0' }, ({ port }) =>
    console.log(`Cracoa Común API on :${port}`),
);
