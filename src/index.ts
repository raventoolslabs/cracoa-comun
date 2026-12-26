import { serve } from '@hono/node-server';
import { appDeps, backgroundTasks } from './api/deps.js';
import { createApp } from './api/http/hono-app.js';
import { loadConfig } from './app/config.js';
import { migrate } from './infrastructure/db/migrate.js';
import { createPool } from './infrastructure/db/pool.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl);
const deps = appDeps(config, pool);
const tasks = config.publicUrl ? backgroundTasks(deps, config.publicUrl) : null;
// Sin esperar al repaso de cada minuto; si falla, lo cuenta y lo repite él.
const onConfirmed = () => void tasks?.publish.execute().catch(() => {});

await migrate(pool);
serve({ fetch: createApp({ ...deps, onConfirmed }).fetch, port: config.port, hostname: '0.0.0.0' }, ({ port }) =>
    console.log(`Cracoa Común API on :${port}`),
);

const every = (minutes: number, name: string, task: { execute(): Promise<void> }) => {
    const run = async () => {
        try {
            await task.execute();
        } catch (error) {
            const errors = error instanceof AggregateError ? error.errors : [error];
            // Solo la primera línea: las demás traen los datos de la llamada.
            for (const { message } of errors) console.error(`${name}: ${String(message).split('\n')[0]}`);
        }
        setTimeout(run, minutes * 60_000);
    };
    void run();
};

if (tasks) {
    every(1, 'Bulletin', tasks.publish);
    // Por lotes: cuantos más junta, menos dice la hora de un registro sobre quién pidió qué.
    // ponytail: un minuto, para no esperar en las pruebas; con personas reales, bastante más.
    if (tasks.register) every(1, 'Certificates', tasks.register);
} else {
    console.warn('COMUN_PUBLIC_URL is not set: the bulletin will not publish anything');
}
if (!deps.tsa) console.warn('COMUN_TSA is not set: no documents will be signed');
if (!deps.issuance) console.warn('COMUN_ISSUER or COMUN_CLAVE_URL is not set: no certificates will be issued');
