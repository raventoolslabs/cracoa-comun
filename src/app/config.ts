// Validada al arrancar: una variable que falta se nota ahora y no en la primera petición.
const required = (name: string): string => {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`Missing environment variable ${name}`);
    return value;
};

export interface ClaveConfig {
    url: string;
    provider: string;
    credentialsPath: string;
    gatewayCertificatePath: string;
}

export interface Config {
    port: number;
    databaseUrl: string;
    cracoaApiUrl: string;
    appSecret: string;
    besuUrl: string;
    keysPath: string;
    adminOrganization: string;
    publicUrl: string | null;
    issuer: string | null;
    tsa: string | null;
    clave: ClaveConfig | null;
    proverPath: string | null;
}

const loadClave = (): ClaveConfig | null => {
    const names = ['COMUN_CLAVE_URL', 'COMUN_CLAVE_PROVIDER', 'COMUN_CLAVE_KEY', 'COMUN_CLAVE_CERT'];
    if (!names.some((name) => process.env[name]?.trim())) return null;
    const [url, provider, credentialsPath, gatewayCertificatePath] = names.map(required);
    return { url, provider, credentialsPath, gatewayCertificatePath };
};

const organismCode = (name: string): string | null => {
    const code = process.env[name]?.trim() || null;
    if (code && !/^[A-Z0-9]{9}$/.test(code)) throw new Error(`${name} must be a 9 character organism code`);
    return code;
};

export const loadConfig = (): Config => {
    const appSecret = required('CRACOA_APP_SECRET');
    if (appSecret.length < 32) throw new Error('CRACOA_APP_SECRET must be at least 32 characters');

    return {
        port: Number(process.env.PORT || 6303),
        databaseUrl: required('DATABASE_URL'),
        cracoaApiUrl: required('CRACOA_API_URL'),
        appSecret,
        // Por defecto, la red y las claves de pnpm network:setup.
        besuUrl: process.env.BESU_RPC_URL || 'http://127.0.0.1:8545',
        keysPath: process.env.KEYS_PATH || 'network/data/keys',
        adminOrganization: required('COMUN_ADMIN_ORGANIZATION'),
        // Queda escrita para siempre en los anuncios y en la red: sin ella no se publica ninguno.
        publicUrl: process.env.COMUN_PUBLIC_URL?.trim() || null,
        // El organismo que emite los certificados. Sin él no se emite ninguno.
        issuer: organismCode('COMUN_ISSUER'),
        // El organismo que pone la fecha a las firmas. Sin él no se firma ningún documento.
        tsa: organismCode('COMUN_TSA'),
        clave: loadClave(),
        // El ejecutable de stark/prover, que ya va en la imagen. Sin él no se comprueban los 3 años en el padrón.
        proverPath: process.env.COMUN_PROVER?.trim() || null,
    };
};

// Fijos: los mismos que tiene la app en CRACOA_APPS de Cracoa.
export const APP_SLUG = 'comun';
export const APP_NAME = 'Cracoa Común';

/** Lo que duran la oferta, el token y el nonce al pedir un certificado. */
export const TOKEN_SECONDS = 300;

/** Lo que vale un enlace para demostrar un certificado sin dar el DNI. */
export const LINK_SECONDS = 600;

/** Lo que tiene una persona para identificarse en Cl@ve y volver. */
export const IDENTIFICATION_SECONDS = 600;
