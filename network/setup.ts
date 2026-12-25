// Crea una red nueva en network/data: validadores, cuentas, claves ML-DSA y el génesis con los contratos ya inscritos.
// Se ejecuta una vez (pnpm network:setup). Para empezar de cero: parar la red y borrar network/data.
import { execFileSync, spawnSync } from 'node:child_process';
import {
    chmodSync,
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    renameSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { DOCUMENT_REGISTRY, documentRegistryAbi, TRUST_REGISTRY, trustRegistryAbi } from '@comun/core/contracts';
import { AUTHORITY_CONTEXT, generateKeyPair, sign } from '@comun/core/pqc';
import { type CertificateRequest, fingerprintOf, issueCertificate } from '@comun/core/x509';
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts';

const ROOT = import.meta.dirname;
const DATA = join(ROOT, 'data');
const CONFIG = join(DATA, 'config');
const KEYS = join(DATA, 'keys');
const GENERATED = join(DATA, 'generated');
const CONTRACTS = join(ROOT, '..', 'contracts');
const ENV = { ...process.env, PATH: [process.env.PATH, join(homedir(), '.foundry', 'bin')].join(delimiter) };

const forge = (...args: string[]) => {
    const { status, stdout, stderr, error } = spawnSync('forge', args, { cwd: CONTRACTS, env: ENV, encoding: 'utf8' });
    if (error) throw new Error('Could not run forge. Is Foundry installed? (https://getfoundry.sh)', { cause: error });
    if (status !== 0) throw new Error(`forge ${args[0]} failed:\n${stdout}${stderr}`);
};

// Autorizar una cuenta nueva obliga a reiniciar los nodos: estas esperan a los organismos y entidades que vengan.
const RESERVE_ACCOUNTS = 10;

if (existsSync(DATA)) {
    console.error('network/data already exists: deleting it loses the keys and the chain');
    process.exit(1);
}
// Antes de crear nada: sin Foundry no hay génesis.
forge('build');
for (const [name, abi] of Object.entries({ TrustRegistry: trustRegistryAbi, DocumentRegistry: documentRegistryAbi })) {
    const artifact = readFileSync(join(CONTRACTS, 'out', `${name}.sol`, `${name}.json`), 'utf8');
    // El backend y la web hablarían con unos contratos que no son estos.
    if (!isDeepStrictEqual(JSON.parse(artifact).abi, abi)) throw new Error(`Outdated ${name} ABI: pnpm contracts:abi`);
}

process.umask(0o077);
mkdirSync(CONFIG, { recursive: true });
mkdirSync(KEYS);

const [uid, gid] = [process.getuid!(), process.getgid!()];
const image = readFileSync(join(ROOT, 'docker-compose.yml'), 'utf8').match(/image: (\S+)/)![1];

// --- Cuentas de la red y claves de quienes arrancan inscritos ---

const accounts: string[] = [];
const createAccount = (name: string) => {
    const key = generatePrivateKey();
    writeFileSync(join(KEYS, `${name}.key`), key);
    accounts.push(privateKeyToAddress(key));
    return privateKeyToAddress(key);
};
const createHolder = (code: string, name: string) => {
    const keys = generateKeyPair();
    // El número de la clave: al cambiarla se añade otro fichero, sin borrar este.
    writeFileSync(join(KEYS, `${code}-1.seed`), Buffer.from(keys.seed).toString('hex'));
    return { code, name, account: createAccount(code), ...keys };
};

const timestamp = Math.floor(Date.now() / 1000);
const [signerA, signerB] = [createAccount('signer-a'), createAccount('signer-b')];
const registrar = createHolder('PRB000001', 'Registro Común (simulado)');
const bulletin = createHolder('PRB000002', 'Boletín Común (simulado)');
const authority = createHolder('PRB000003', 'Entidad Certificadora Uno (simulada)');
for (let i = 1; i <= RESERVE_ACCOUNTS; i++) createAccount(`reserve-${String(i).padStart(2, '0')}`);

// --- Reconocimiento mutuo: la entidad certifica al registrador y él firma la inscripción de la entidad ---

const certify = (holder: typeof registrar, years: number, extra: Partial<CertificateRequest> = {}) => {
    const notAfter = new Date(timestamp * 1000);
    notAfter.setUTCFullYear(notAfter.getUTCFullYear() + years);
    return issueCertificate({
        subject: holder,
        publicKey: holder.publicKey,
        issuer: authority,
        notBefore: new Date(timestamp * 1000),
        notAfter,
        ...extra,
    });
};
const hex = (bytes: Uint8Array) => `0x${Buffer.from(bytes).toString('hex')}`;
const entry = ({ code, name, account }: typeof registrar, certificate: Uint8Array) => ({
    code,
    name,
    account,
    certificate: hex(certificate),
});

const authorityCertificate = certify(authority, 10, { isAuthority: true });
const endorsement = sign(authorityCertificate, registrar.secretKey, { context: AUTHORITY_CONTEXT });

const [input, state] = ['genesis-input.json', 'genesis-state.json'].map((name) => join(CONTRACTS, 'out', name));
writeFileSync(
    input,
    JSON.stringify({
        timestamp,
        signerA,
        signerB,
        registrar: entry(registrar, certify(registrar, 5)),
        bulletin: entry(bulletin, certify(bulletin, 5)),
        authority: { ...entry(authority, authorityCertificate), endorsement: hex(endorsement) },
    }),
);
forge('script', 'script/Genesis.s.sol');
const { [TRUST_REGISTRY]: trust, [DOCUMENT_REGISTRY]: documents } = JSON.parse(readFileSync(state, 'utf8'));
if (!trust?.code || !documents?.code) throw new Error('The contracts are not in the genesis state');
rmSync(input);
rmSync(state);

// --- Validadores y génesis ---

// Besu calcula el extraData del génesis con los validadores que acaba de crear.
execFileSync(
    'docker',
    [
        ...[
            'run',
            '--rm',
            '--user',
            `${uid}:${gid}`,
            '-v',
            `${ROOT}/genesis.json:/genesis.json:ro`,
            '-v',
            `${DATA}:/out`,
        ],
        ...[image, 'operator', 'generate-blockchain-config'],
        ...['--config-file=/genesis.json', '--to=/out/generated', '--private-key-file-name=key'],
    ],
    { stdio: 'inherit' },
);

const allowlist = `accounts-allowlist=${JSON.stringify(accounts)}\n`;
const enodes = readdirSync(join(GENERATED, 'keys')).map((address, i) => {
    const node = join(DATA, `node-${i + 1}`);
    renameSync(join(GENERATED, 'keys', address), node);
    chmodSync(join(node, 'key'), 0o600);
    writeFileSync(join(node, 'permissions_config.toml'), allowlist);
    return `enode://${readFileSync(join(node, 'key.pub'), 'utf8').trim().replace(/^0x/, '')}@10.63.0.${11 + i}:30303`;
});

const genesis = JSON.parse(readFileSync(join(GENERATED, 'genesis.json'), 'utf8'));
genesis.timestamp = `0x${timestamp.toString(16)}`;
genesis.alloc = { [TRUST_REGISTRY]: trust, [DOCUMENT_REGISTRY]: documents };
writeFileSync(join(CONFIG, 'genesis.json'), JSON.stringify(genesis));
rmSync(GENERATED, { recursive: true });
writeFileSync(join(CONFIG, 'static-nodes.json'), JSON.stringify(enodes, null, 4));

// Lo que se publica fuera de la red: sin contrastarlo ahí, el registro se avalaría a sí mismo.
const published = {
    chainId: genesis.config.chainId,
    startedAt: new Date(timestamp * 1000).toISOString(),
    trustRegistry: TRUST_REGISTRY,
    documentRegistry: DOCUMENT_REGISTRY,
    fingerprints: Object.fromEntries(
        [registrar, bulletin, authority].map(({ code, publicKey }) => [code, fingerprintOf(publicKey)]),
    ),
};
writeFileSync(join(CONFIG, 'published.json'), `${JSON.stringify(published, null, 4)}\n`);
writeFileSync(join(ROOT, '.env'), `COMUN_UID=${uid}\nCOMUN_GID=${gid}\n`);

console.log('Network ready. To publish outside the network (network/data/config/published.json):');
console.log(published);
