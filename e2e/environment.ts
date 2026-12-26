// La aplicación de verdad contra una red Anvil, un Postgres y un Cracoa que solo existen mientras dura. Nunca usa network/data ni
// el puerto 8545: en la máquina de PRE, esa red es la de PRE.
import { type ChildProcess, execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, openSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import pg from 'pg';
import { claveKeys, claveServer } from './clave.js';

const ROOT = join(import.meta.dirname, '..');
const [WEB, API, CHAIN, DB, CRACOA, CLAVE] = [6412, 6413, 6414, 6415, 6416, 6417];
const POSTGRES = 'comun-e2e-postgres';
const DATABASE_URL = `postgres://postgres:e2e@127.0.0.1:${DB}/postgres`;
export const TSA = 'PRB000006';
export const ISSUER = 'PRB000005';

/** El mismo servidor con dos nombres: con el primero solo se sirve la zona pública. La extensión lleva escrito este. */
export const PUBLIC_URL = `http://localhost:${WEB}`;
export const ADMIN_URL = `http://127.0.0.1:${WEB}`;
export const CLAVE_URL = `http://localhost:${CLAVE}/Proxy2/ServiceProvider`;

/** Quien entra es el token: dos personas que administran el registro y una que no. */
export const USERS: Record<string, object> = Object.fromEntries(
    [
        ['marta', 'admin'],
        ['pablo', 'admin'],
        ['lucia', 'user'],
    ].map(([id, role]) => [
        id,
        { user: { id, name: id, email: `${id}@example.org`, role, organization: { id: 'e2e', name: 'Registro' } } },
    ]),
);

const until = async (what: string, ready: () => Promise<unknown>, child?: ChildProcess) => {
    for (const end = Date.now() + 30_000; ;) {
        if (await ready().catch(() => false)) return;
        if (Date.now() > end || (child && child.exitCode !== null)) throw new Error(`${what} did not start`);
        await new Promise((resolve) => setTimeout(resolve, 200));
    }
};

/** `prover`, el ejecutable de stark/prover; sin él no se puede comprobar «más de 3 años». */
export const startEnvironment = async ({ prover = '' } = {}) => {
    const dir = mkdtempSync(join(tmpdir(), 'comun-e2e-'));
    const processes = new Map<string, ChildProcess>();
    const logs = (name: string) => join(dir, `${name}.log`);

    const run = (name: string, command: string, args: string[], env: Record<string, string> = {}, cwd = ROOT) => {
        const log = openSync(logs(name), 'a');
        const PATH = [process.env.PATH, join(homedir(), '.foundry', 'bin')].join(delimiter);
        const child = spawn(command, args, { cwd, env: { ...process.env, PATH, ...env }, stdio: ['ignore', log, log] });
        child.on('error', (error) => console.error(name, error));
        processes.set(name, child);
    };
    const halt = async (name: string) => {
        const child = processes.get(name);
        processes.delete(name);
        if (!child || child.exitCode !== null) return;
        const closed = new Promise((resolve) => child.once('close', resolve));
        child.kill();
        await closed;
    };

    // --- La red: network/setup.ts en una copia, porque escribe en la carpeta de al lado ---

    const createNetwork = () => {
        for (const path of ['network/setup.ts', 'network/genesis.json', 'network/docker-compose.yml', 'contracts']) {
            cpSync(join(ROOT, path), join(dir, path), {
                recursive: true,
                filter: (source) => !/contracts\/(out|cache)$/.test(source),
            });
        }
        symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
        writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
        const tsx = import.meta.resolve('tsx');
        execFileSync('node', ['--import', tsx, join(dir, 'network/setup.ts')], { cwd: dir, stdio: 'pipe' });
        // Anvil no sabe de QBFT: del génesis solo le hacen falta los contratos.
        const { alloc, timestamp, gasLimit } = JSON.parse(
            readFileSync(join(dir, 'network/data/config/genesis.json'), 'utf8'),
        );
        const config = { chainId: 630463, londonBlock: 0, shanghaiTime: 0, cancunTime: 0 };
        writeFileSync(
            join(dir, 'anvil.json'),
            JSON.stringify({ config, alloc, timestamp, gasLimit, difficulty: '0x0' }),
        );
    };
    const rpc = async (method: string, params: unknown[] = []) => {
        const response = await fetch(`http://127.0.0.1:${CHAIN}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        });
        const { result, error } = (await response.json()) as { result?: unknown; error?: { message: string } };
        if (error) throw new Error(error.message);
        return result;
    };
    let state: unknown;
    const startChain = async () => {
        const free = ['--gas-price', '0', '--base-fee', '0', '--no-priority-fee', '--accounts', '0'];
        const genesis = ['--init', join(dir, 'anvil.json')];
        run('anvil', 'anvil', ['--port', String(CHAIN), '--chain-id', '630463', '--silent', ...free, ...genesis]);
        await until('anvil', () => rpc('eth_blockNumber'), processes.get('anvil'));
        if (state) await rpc('anvil_loadState', [state]);
    };
    const stopChain = async () => {
        state = await rpc('anvil_dumpState');
        await halt('anvil');
    };

    const startDatabase = async () => {
        const publish = `127.0.0.1:${DB}:5432`;
        const options = ['--rm', '-d', '--name', POSTGRES, '-e', 'POSTGRES_PASSWORD=e2e', '-p', publish];
        execFileSync('docker', ['run', ...options, 'postgres:18-alpine'], { stdio: 'pipe' });
        await until('postgres', async () => {
            const client = new pg.Client(DATABASE_URL);
            client.on('error', () => {});
            await client.connect();
            await client.query('CREATE SCHEMA IF NOT EXISTS app_comun');
            await client.end();
            return true;
        });
    };

    const cracoa = createServer((request, response) => {
        const user = USERS[request.headers.authorization?.replace('Bearer ', '') ?? ''];
        response.writeHead(user ? 200 : 401, { 'content-type': 'application/json' }).end(JSON.stringify(user ?? {}));
    });

    const keys = claveKeys(join(dir, 'clave'));
    const clave = claveServer(CLAVE, keys);

    const startApi = async () => {
        run('api', 'node', ['--import', 'tsx', 'src/index.ts'], {
            PORT: String(API),
            DATABASE_URL,
            CRACOA_API_URL: `http://127.0.0.1:${CRACOA}`,
            CRACOA_APP_SECRET: 'e2e'.repeat(12),
            BESU_RPC_URL: `http://127.0.0.1:${CHAIN}`,
            KEYS_PATH: join(dir, 'network/data/keys'),
            COMUN_PUBLIC_URL: PUBLIC_URL,
            COMUN_ADMIN_ORGANIZATION: 'e2e',
            COMUN_ISSUER: ISSUER,
            COMUN_TSA: TSA,
            COMUN_PROVER: prover,
            COMUN_CLAVE_URL: CLAVE_URL,
            COMUN_CLAVE_PROVIDER: 'simulado',
            COMUN_CLAVE_KEY: keys.providerPath,
            COMUN_CLAVE_CERT: keys.gatewayCertificatePath,
        });
        await until('api', async () => (await fetch(`http://127.0.0.1:${API}/health`)).ok, processes.get('api'));
    };
    // Como en web/Dockerfile.
    const startWeb = async () => {
        const site = join(dir, 'site');
        cpSync(join(ROOT, 'web/.next/standalone'), site, { recursive: true, verbatimSymlinks: true });
        cpSync(join(ROOT, 'web/.next/static'), join(site, 'web/.next/static'), { recursive: true });
        cpSync(join(ROOT, 'web/public'), join(site, 'web/public'), { recursive: true });
        const env = {
            PORT: String(WEB),
            HOSTNAME: '127.0.0.1',
            API_URL: `http://127.0.0.1:${API}`,
            COMUN_PUBLIC_URL: PUBLIC_URL,
        };
        run('web', 'node', ['web/server.js'], env, site);
        await until('web', async () => (await fetch(`${PUBLIC_URL}/comun`)).ok, processes.get('web'));
    };

    // Al salir, también si un test revienta: no puede quedar nada arrancado.
    const clean = () => {
        for (const child of processes.values()) child.kill();
        processes.clear();
        spawnSync('docker', ['rm', '-f', POSTGRES], { stdio: 'ignore' });
        rmSync(dir, { recursive: true, force: true });
    };
    process.once('exit', clean);
    for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => process.exit(1));
    const stop = async () => {
        for (const name of ['web', 'api', 'anvil']) await halt(name);
        cracoa.close();
        clave.close();
        clean();
    };

    try {
        createNetwork();
        cracoa.listen(CRACOA, '127.0.0.1');
        await Promise.all([startChain(), startDatabase()]);
        await startApi();
        await startWeb();
    } catch (error) {
        for (const name of ['anvil', 'api', 'web']) {
            try {
                console.error(`--- ${name}\n${readFileSync(logs(name), 'utf8').slice(-2000)}`);
            } catch {
                // Sin registro: no arrancó.
            }
        }
        await stop();
        throw error;
    }

    return {
        stop,
        rpc,
        /** Las huellas del arranque, para publicarlas fuera de la red. */
        published: JSON.parse(readFileSync(join(dir, 'network/data/config/published.json'), 'utf8')) as unknown,
        log: (name: 'api' | 'web') => readFileSync(logs(name), 'utf8'),
        query: async (sql: string) => {
            const client = new pg.Client(DATABASE_URL);
            await client.connect();
            const { rows } = await client.query(sql);
            await client.end();
            return rows;
        },
        /** Como quien administra: `user`, uno de USERS. */
        admin: async (user: string, path: string, body?: unknown) => {
            const response = await fetch(`http://127.0.0.1:${API}/api/registry${path}`, {
                method: body === undefined ? 'GET' : 'POST',
                headers: { authorization: `Bearer ${user}`, 'content-type': 'application/json' },
                body: body === undefined ? undefined : JSON.stringify(body),
            });
            const text = await response.text();
            if (!response.ok) throw new Error(`${path}: ${response.status} ${text}`);
            return text ? JSON.parse(text) : null;
        },
        stopChain,
        startChain,
        /** El lote sale al arrancar y luego cada minuto: así no se espera. */
        restartApi: async () => {
            await halt('api');
            await startApi();
        },
        forward: async (days: number) => {
            await rpc('evm_increaseTime', [days * 86_400]);
            await rpc('evm_mine');
        },
    };
};
export type Environment = Awaited<ReturnType<typeof startEnvironment>>;
