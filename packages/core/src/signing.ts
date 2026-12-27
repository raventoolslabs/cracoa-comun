import { argon2idAsync } from '@noble/hashes/argon2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { documentIdFrom } from './csv.js';
import { rootOf } from './disclosure.js';
import { readPersonCertificate } from './x509.js';

// La firma de una persona: su certificado en la red, y cómo se cifra con una contraseña lo que guarda (docs/firma.md).

const ID_PREFIX = utf8ToBytes('cracoa-comun:signing-id:v1:');
const SALT_PREFIX = utf8ToBytes('cracoa-comun:signing-salt:v1:');

/**
 * Lo único que va a la red de un certificado de firma: un identificador y la raíz de un árbol con un solo dato, su huella. La sal
 * sale de su número de serie, que es aleatorio: sin tener el certificado no se puede probar de quién es. null, si no es de una
 * persona.
 */
export const signingEntry = (certificate: Uint8Array): { documentId: string; root: Uint8Array } | null => {
    const info = readPersonCertificate(certificate);
    if (!info || info.serial.length !== 16) return null;
    const salt = sha256(new Uint8Array([...SALT_PREFIX, ...info.serial])).slice(0, 16);
    return {
        documentId: documentIdFrom(new Uint8Array([...ID_PREFIX, ...info.serial])),
        root: rootOf([{ key: 'signing_certificate', value: bytesToHex(sha256(certificate)), salt }]),
    };
};

/** Si acaba de emitirse y aún puede no estar en la red. Pasado ese rato, si no está es que se anuló antes de llegar. */
export const mayBeOnItsWay = ({ notBefore }: { notBefore: Date }, now = new Date()): boolean =>
    now.getTime() - notBefore.getTime() < 3_600_000;

export const MIN_PASSWORD = 10;

/** Algo cifrado con una contraseña. En listas de números, que es lo que guarda chrome.storage. */
export interface Sealed {
    salt: number[];
    iv: number[];
    box: number[];
}

/** Argon2id (RFC 9106, 64 MiB) para que probar contraseñas salga caro, y AES-GCM. */
const boxKey = async (password: string, salt: Uint8Array): Promise<CryptoKey> => {
    // La misma contraseña se puede escribir con acentos distintos según el teclado.
    const text = utf8ToBytes(password.normalize('NFKC'));
    const key = await argon2idAsync(text, salt, { t: 3, m: 65_536, p: 4, dkLen: 32 });
    return crypto.subtle.importKey('raw', new Uint8Array(key), 'AES-GCM', false, ['encrypt', 'decrypt']);
};

export const seal = async (contents: Uint8Array, password: string): Promise<Sealed> => {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await boxKey(password, salt);
    const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new Uint8Array(contents));
    return { salt: [...salt], iv: [...iv], box: [...new Uint8Array(box)] };
};

/** null, si no es esa contraseña. */
export const unseal = async ({ salt, iv, box }: Sealed, password: string): Promise<Uint8Array | null> => {
    const key = await boxKey(password, new Uint8Array(salt));
    return crypto.subtle
        .decrypt({ name: 'AES-GCM', iv: new Uint8Array(iv) }, key, new Uint8Array(box))
        .then((contents) => new Uint8Array(contents))
        .catch(() => null);
};
