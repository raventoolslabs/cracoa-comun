// Crea una red nueva en network/data: claves de los validadores, génesis y la cuenta que puede escribir.
// Se ejecuta una vez (pnpm network:setup). Para empezar de cero: parar la red y borrar network/data.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts';

const ROOT = import.meta.dirname;
const DATA = join(ROOT, 'data');
const CONFIG = join(DATA, 'config');
const GENERATED = join(DATA, 'generated');

if (existsSync(DATA)) {
    console.error('network/data already exists: deleting it loses the keys and the chain');
    process.exit(1);
}

process.umask(0o077);
mkdirSync(CONFIG, { recursive: true });

const [uid, gid] = [process.getuid!(), process.getgid!()];
const image = readFileSync(join(ROOT, 'docker-compose.yml'), 'utf8').match(/image: (\S+)/)![1];

// Besu calcula el extraData del génesis con los validadores que acaba de crear.
execFileSync(
    'docker',
    [
        ...['run', '--rm', '--user', `${uid}:${gid}`, '-v', `${ROOT}/genesis.json:/genesis.json:ro`, '-v', `${DATA}:/out`],
        ...[image, 'operator', 'generate-blockchain-config'],
        ...['--config-file=/genesis.json', '--to=/out/generated', '--private-key-file-name=key'],
    ],
    { stdio: 'inherit' },
);

const operatorKey = generatePrivateKey();
const allowlist = `accounts-allowlist=["${privateKeyToAddress(operatorKey)}"]\n`;

const enodes = readdirSync(join(GENERATED, 'keys')).map((address, i) => {
    const node = join(DATA, `node-${i + 1}`);
    renameSync(join(GENERATED, 'keys', address), node);
    chmodSync(join(node, 'key'), 0o600);
    writeFileSync(join(node, 'permissions_config.toml'), allowlist);
    return `enode://${readFileSync(join(node, 'key.pub'), 'utf8').trim().replace(/^0x/, '')}@10.63.0.${11 + i}:30303`;
});

renameSync(join(GENERATED, 'genesis.json'), join(CONFIG, 'genesis.json'));
rmSync(GENERATED, { recursive: true });
writeFileSync(join(CONFIG, 'static-nodes.json'), JSON.stringify(enodes, null, 4));
writeFileSync(join(DATA, 'operator.key'), operatorKey);
writeFileSync(join(ROOT, '.env'), `COMUN_UID=${uid}\nCOMUN_GID=${gid}\n`);

console.log(`Network ready. Operator account: ${privateKeyToAddress(operatorKey)}`);
