import { argon2idAsync } from '@noble/hashes/argon2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

// El árbol de datos de un certificado (docs/formato-arbol.md). stark/tree lo implementa igual: si cambia uno, cambian los
// dos.

/** Los datos del certificado de empadronamiento, en su orden. */
export const CERTIFICATE_KEYS = [
    'name',
    'dni_code',
    'municipality',
    'address',
    'registered_since',
    'household',
    'holder_key',
    'issued_on',
] as const;
export type CertificateKey = (typeof CERTIFICATE_KEYS)[number];

export interface Field<K extends string = string> {
    key: K;
    value: string;
    /** 16 bytes. Sin ella, un dato oculto con pocos valores posibles se adivina probando. */
    salt: Uint8Array;
}

/** Un dato del que solo se guarda su hoja: el árbol sigue entero y el valor no se puede recuperar. */
export interface HiddenField<K extends string = string> {
    key: K;
    leaf: Uint8Array;
    value?: undefined;
}

/** Un dato con lo que hace falta para llegar a la raíz sin ver los demás. */
export interface Disclosure<K extends string = string> extends Field<K> {
    index: number;
    /** Los hermanos, de la hoja a la raíz. */
    path: Uint8Array[];
}

const SALT_LENGTH = 16;
const SEPARATOR = 0x1f;
const PADDING = sha256(new Uint8Array([0x02]));

const node = (left: Uint8Array, right: Uint8Array): Uint8Array => sha256(new Uint8Array([0x01, ...left, ...right]));

const leaf = ({ key, value, salt }: Field): Uint8Array => {
    const name = utf8ToBytes(key);
    // Con otra longitud o con el separador en la clave, dos datos distintos podrían dar la misma hoja.
    if (salt.length !== SALT_LENGTH || name.includes(SEPARATOR)) throw new Error('Invalid field');
    return sha256(new Uint8Array([0x00, ...salt, ...name, SEPARATOR, ...utf8ToBytes(value)]));
};

/** Todos los niveles, de las hojas a la raíz. */
const levelsOf = (leaves: Uint8Array[]): Uint8Array[][] => {
    if (leaves.length === 0) throw new Error('A tree needs at least one field');
    while (!Number.isInteger(Math.log2(leaves.length))) leaves.push(PADDING);

    const levels = [leaves];
    while (levels.at(-1)!.length > 1) {
        const below = levels.at(-1)!;
        levels.push(Array.from({ length: below.length / 2 }, (_, i) => node(below[2 * i], below[2 * i + 1])));
    }
    return levels;
};

/** Cada dato con su sal nueva, en el orden del certificado. */
export const createFields = (values: Record<CertificateKey, string>): Field<CertificateKey>[] =>
    CERTIFICATE_KEYS.map((key) => ({
        key,
        value: values[key],
        salt: crypto.getRandomValues(new Uint8Array(SALT_LENGTH)),
    }));

export const rootOf = (fields: readonly Field[]): Uint8Array => levelsOf(fields.map(leaf)).at(-1)![0];

export const hide = <K extends string>(field: Field<K>): HiddenField<K> => ({ key: field.key, leaf: leaf(field) });

/** Solo los datos pedidos, cada uno con su camino. */
export const disclose = <K extends string>(
    fields: readonly (Field<K> | HiddenField<K>)[],
    keys: readonly K[],
): Disclosure<K>[] => {
    const levels = levelsOf(fields.map((field) => ('leaf' in field ? field.leaf : leaf(field))));
    return keys.map((key) => {
        const index = fields.findIndex((field) => field.key === key);
        const field = fields[index];
        if (!field || 'leaf' in field) throw new Error(`Unknown field ${key}`);
        return { ...field, index, path: levels.slice(0, -1).map((level, i) => level[(index >> i) ^ 1]) };
    });
};

/** La raíz a la que lleva un dato; null si no es de un certificado. Quien verifica la compara con la firmada. */
export const rootFromDisclosure = (disclosure: Disclosure): Uint8Array | null => {
    const { key, index, path, salt } = disclosure;
    const depth = Math.log2(CERTIFICATE_KEYS.length);
    // La clave fija el índice: un dato no puede pasar por otro.
    if (CERTIFICATE_KEYS[index] !== key || path.length !== depth || salt.length !== SALT_LENGTH) return null;
    if (path.some((sibling) => sibling.length !== 32)) return null;
    return path.reduce(
        (hash, sibling, level) => ((index >> level) & 1 ? node(sibling, hash) : node(hash, sibling)),
        leaf(disclosure),
    );
};

const LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE';
const NIE_PREFIX = 'XYZ';

/** Un DNI o NIE como lo escribe una persona, en su forma única (99999999R); null si la letra no corresponde. */
export const parseIdNumber = (input: string): string | null => {
    const text = input.toUpperCase().replace(/[\s.-]/g, '');
    // A un DNI antiguo le pueden faltar los ceros de delante.
    const id = /^\d{1,7}[A-Z]$/.test(text) ? text.padStart(9, '0') : text;
    if (!/^(\d{8}|[XYZ]\d{7})[A-Z]$/.test(id)) return null;
    const number = Number(id.slice(0, 8).replace(/^[XYZ]/, (letter) => String(NIE_PREFIX.indexOf(letter))));
    return LETTERS[number % 23] === id[8] ? id : null;
};

const DNI_CODE_PREFIX = utf8ToBytes('cracoa-comun:dni-code:v1:');

/**
 * El DNI o NIE, ya normalizado, mezclado con el CSV. Solo quien tiene el CSV puede probar números, y Argon2 (RFC 9106,
 * 64 MiB) encarece cada intento.
 */
export const dniCode = async (idNumber: string, csv: string): Promise<string> => {
    const salt = sha256(new Uint8Array([...DNI_CODE_PREFIX, ...utf8ToBytes(csv)])).slice(0, SALT_LENGTH);
    return bytesToHex(await argon2idAsync(utf8ToBytes(idNumber), salt, { t: 3, m: 65_536, p: 4, dkLen: 32 }));
};

const ACCESS_PREFIX = utf8ToBytes('cracoa-comun:access:v1:');

/**
 * Lo que envía quien comprueba para que el servidor le dé los datos: demuestra que conoce el CSV y el DNI o NIE sin decirlos.
 * El identificador del documento no basta, porque en la red lo ve cualquiera.
 */
export const accessOf = (code: string): string =>
    bytesToHex(sha256(new Uint8Array([...ACCESS_PREFIX, ...utf8ToBytes(code)])));

const HOLDER_ACCESS_PREFIX = utf8ToBytes('cracoa-comun:holder-access:v1:');

/** Lo mismo, pero solo del CSV: con él la titular recupera el nonce con el que se pidió su certificado. */
export const holderAccessOf = (csv: string): string =>
    bytesToHex(sha256(new Uint8Array([...HOLDER_ACCESS_PREFIX, ...utf8ToBytes(csv)])));

/** Lo que recibe quien comprueba un certificado, y nada más. */
export const DISCLOSED_KEYS = ['municipality', 'dni_code'] as const satisfies readonly CertificateKey[];
/** Lo que recibe si se lo demuestran sin dar el DNI. */
export const PRESENTED_KEYS = ['municipality', 'holder_key'] as const satisfies readonly CertificateKey[];
