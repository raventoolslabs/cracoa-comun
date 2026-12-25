// Validada al arrancar: una variable que falta se nota ahora y no en la primera petición.
const required = (name: string): string => {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`Missing environment variable ${name}`);
    return value;
};

export interface Config {
    port: number;
    databaseUrl: string;
    cracoaApiUrl: string;
    appSecret: string;
}

export const loadConfig = (): Config => {
    const appSecret = required('CRACOA_APP_SECRET');
    if (appSecret.length < 32) throw new Error('CRACOA_APP_SECRET must be at least 32 characters');

    return {
        port: Number(process.env.PORT || 6303),
        databaseUrl: required('DATABASE_URL'),
        cracoaApiUrl: required('CRACOA_API_URL'),
        appSecret,
    };
};

// Fijos: los mismos que tiene la app en CRACOA_APPS de Cracoa.
export const APP_SLUG = 'comun';
export const APP_NAME = 'Cracoa Común';
