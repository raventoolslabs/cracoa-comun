import { argon2idAsync } from '@noble/hashes/argon2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { generateKeyPair } from './pqc.js';
import { seal, type Sealed, unseal } from './signing.js';
import { readPersonCertificate } from './x509.js';

// Una identidad de la cartera, y el archivo .ide con el que se lleva a otra (docs/firma.md).

/** Lo que tiene la cartera de una persona. Se guarda entera cifrada con su contraseña. */
export interface Identity {
    /** Su certificado de firma: dice quién es y hasta cuándo vale. */
    certificate: Uint8Array;
    /** La semilla de la clave de ese certificado. 32 bytes. */
    signing: Uint8Array;
    /** De la que salen las claves de sus certificados de empadronamiento. 32 bytes. */
    holder: Uint8Array;
}

const SEED_LENGTH = 32;

export const sealIdentity = ({ signing, holder, certificate }: Identity, password: string): Promise<Sealed> => {
    if (signing.length !== SEED_LENGTH || holder.length !== SEED_LENGTH) throw new Error('Invalid seed');
    return seal(new Uint8Array([...signing, ...holder, ...certificate]), password);
};

/** null, si no es esa contraseña o si lo que hay dentro no es una identidad. */
export const openIdentity = async (sealed: Sealed, password: string): Promise<Identity | null> => {
    const contents = await unseal(sealed, password);
    if (!contents || contents.length <= 2 * SEED_LENGTH) return null;
    const signing = contents.slice(0, SEED_LENGTH);
    const holder = contents.slice(SEED_LENGTH, 2 * SEED_LENGTH);
    const certificate = contents.slice(2 * SEED_LENGTH);
    // El archivo puede venir de cualquiera: que la clave sea la del certificado.
    const info = readPersonCertificate(certificate);
    const { publicKey } = generateKeyPair(signing);
    return info && bytesToHex(info.publicKey) === bytesToHex(publicKey) ? { certificate, signing, holder } : null;
};

/**
 * Dónde está la identidad de alguien, sin escribir su DNI o NIE. Hay pocos números posibles: con Argon2id y una sal de cada
 * ordenador, probarlos todos sale caro.
 */
export const identityIdOf = async (idNumber: string, salt: Uint8Array): Promise<string> =>
    bytesToHex(await argon2idAsync(utf8ToBytes(idNumber), salt, { t: 3, m: 65_536, p: 4, dkLen: 32 }));

const FORMAT = 'cracoa-comun-ide';
const VERSION = 1;

/** El archivo .ide: la identidad cifrada, y nada que diga de quién es. */
export const writeIdentityFile = ({ salt, iv, box }: Sealed): string =>
    JSON.stringify({ format: FORMAT, version: VERSION, salt, iv, box });

/** Un certificado ocupa unos 6 KB; con su clave y en números, menos de 40. */
export const MAX_IDENTITY_FILE = 100_000;

const isBytes = (value: unknown): value is number[] =>
    Array.isArray(value) && value.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255);

/** null, si no es un archivo de estos. */
export const readIdentityFile = (text: string): Sealed | null => {
    if (text.length > MAX_IDENTITY_FILE) return null;
    try {
        const { format, version, salt, iv, box } = JSON.parse(text);
        if (format !== FORMAT || version !== VERSION || ![salt, iv, box].every(isBytes)) return null;
        return salt.length === 16 && iv.length === 12 ? { salt, iv, box } : null;
    } catch {
        return null;
    }
};
