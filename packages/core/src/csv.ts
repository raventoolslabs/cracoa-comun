import { sha256 } from '@noble/hashes/sha2.js';
import { encode } from 'uqr';

// Base32 de Crockford: sin I, L, O ni U, que se confunden al copiar el código a mano desde un papel.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CSV_LENGTH = 28;
const DOCUMENT_ID_LENGTH = 30;
const DOCUMENT_ID_PREFIX = new TextEncoder().encode('cracoa-comun:document-id:v1:');

// Un carácter por byte, con sus 5 bits bajos: 256 es múltiplo de 32, así que no hay sesgo.
const toBase32 = (bytes: Uint8Array): string => Array.from(bytes, (byte) => ALPHABET[byte & 31]).join('');

/** Código Seguro de Verificación: 28 caracteres, 140 bits aleatorios. */
export const generateCsv = (): string => toBase32(crypto.getRandomValues(new Uint8Array(CSV_LENGTH)));

/** Lo que escribe una persona, con o sin guiones, en su forma única; null si no puede ser un CSV. */
export const parseCsv = (input: string): string | null => {
    const csv = input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    return csv.length === CSV_LENGTH && [...csv].every((char) => ALPHABET.includes(char)) ? csv : null;
};

export const formatCsv = (csv: string): string => csv.match(/.{4}/g)!.join('-');

/** Un identificador con la forma del ENI, a partir de unos bytes que no se pueden adivinar. */
export const documentIdFrom = (bytes: Uint8Array): string => toBase32(sha256(bytes).slice(0, DOCUMENT_ID_LENGTH));

/** Los 30 caracteres del identificador ENI: con el CSV se llega al documento, pero no al revés. */
export const documentIdOf = (csv: string): string =>
    documentIdFrom(new Uint8Array([...DOCUMENT_ID_PREFIX, ...new TextEncoder().encode(csv)]));

/** Identificador del documento según la norma técnica del ENI: `ES_<órgano>_<año>_<30 caracteres>`. */
export const eniIdentifier = (organism: string, year: number, csv: string): string => {
    if (!/^[A-Z0-9]{9}$/.test(organism)) throw new Error('The organism code must have the 9 characters of DIR3');
    return `ES_${organism}_${year}_${documentIdOf(csv)}`;
};

/** El CSV va tras `#`, que el navegador no envía: así no queda en los logs de ningún servidor. */
export const verificationUrl = (publicUrl: string, csv: string): string =>
    new URL(`/comun/public/verify#${csv}`, publicUrl).href;

/** Los módulos del QR (true, negro), para dibujarlo igual en el PDF y en la web. */
export const verificationQr = (publicUrl: string, csv: string): boolean[][] =>
    encode(verificationUrl(publicUrl, csv)).data;
