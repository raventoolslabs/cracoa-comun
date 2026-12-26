import { sha512 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { DATA, encodeCms, readCms, sameBytes, signCms } from './cms.js';
import { imprintOf, readTimestamp } from './timestamp.js';

// La firma dentro de un PDF (PAdES, docs/firma.md). La firma cubre el fichero entero menos el hueco donde va ella, y en el
// hueco solo se admite una forma de escribirla: así no se puede cambiar ni un byte. No hace falta entender el PDF.

/** La marca de las firmas de aquí, para distinguir una estropeada de la que hizo otro programa. */
export const MARK = 'ComunSignature';
/** Lo que va en ByteRange hasta saber los números, que tienen que caber en el mismo sitio. */
export const UNKNOWN = 1_234_567_890;
/** Los bytes para la firma, su certificado y el sello con el suyo: unos 18 000. */
export const HOLE_SIZE = 24_000;

const BYTE_RANGE = '/ByteRange';
const RANGE = /\/ByteRange \[ 0 (\d{1,10}) (\d{1,10}) (\d{1,10}) \]/g;

export interface PdfSignature {
    certificate: Uint8Array;
    signature: Uint8Array;
    timestamp: Uint8Array;
}

/** `changed`: no es el que se firmó aquí. `foreign`: lleva una firma de otro programa. */
export type PdfReading = 'unsigned' | 'foreign' | 'changed' | PdfSignature;

// Un carácter por byte: las posiciones son las mismas.
const textOf = (bytes: Uint8Array): string => new TextDecoder('latin1').decode(bytes);

export const isPdf = (bytes: Uint8Array): boolean => textOf(bytes.subarray(0, 1024)).includes('%PDF-');
export const hasSignature = (pdf: Uint8Array): boolean => textOf(pdf).includes(BYTE_RANGE);

/** El resumen de todo menos el hueco, que va de `start` a `end` con sus ángulos. */
const digestOf = (pdf: Uint8Array, start: number, end: number): Uint8Array =>
    sha512.create().update(pdf.subarray(0, start)).update(pdf.subarray(end)).digest();

/** Lo que hay en el hueco: la firma en hexadecimal, en minúsculas, y ceros hasta el final. */
const fill = (cms: Uint8Array, digits: number): string => bytesToHex(cms).padEnd(digits, '0');

/** Los bytes de un DER, sin lo que venga detrás: su longitud va al principio. */
const trim = (hex: string): Uint8Array => {
    const [tag, size, high, low] = hexToBytes(hex.slice(0, 8));
    if (tag !== 0x30 || size !== 0x82) throw new Error('Not a signature');
    return hexToBytes(hex.slice(0, 2 * (4 + high * 256 + low)));
};

const readHole = (text: string, start: number, end: number) => {
    try {
        const hex = text.slice(start + 1, end - 1);
        const bytes = trim(hex);
        const cms = text[start] === '<' && text[end - 1] === '>' && fill(bytes, hex.length) === hex && readCms(bytes);
        return cms && cms.type === DATA && !cms.content && cms.timestamp && readTimestamp(cms.timestamp, cms.signature)
            ? { ...cms, timestamp: cms.timestamp }
            : null;
    } catch {
        return null;
    }
};

/** La firma, si cubre el fichero entero. De quién es y si vale se decide con el registro (trust.ts). */
export const readPdfSignature = (pdf: Uint8Array): PdfReading => {
    const text = textOf(pdf);
    const ours = text.includes(`/${MARK}`);
    const ranges = [...text.matchAll(RANGE)];
    const [start, end, rest] = ranges.length === 1 ? ranges[0].slice(1).map(Number) : [0, 0, 0];
    const hole = end > start && readHole(text, start, end);
    if (!hole) return ours ? 'changed' : text.includes(BYTE_RANGE) ? 'foreign' : 'unsigned';

    const whole = end + rest === pdf.length && text.split(BYTE_RANGE).length === 2;
    if (!ours || !whole || !sameBytes(digestOf(pdf, start, end), hole.digest)) return 'changed';
    const { certificate, signature, timestamp } = hole;
    return { certificate, signature, timestamp };
};

/**
 * Firma un PDF que ya lleva el sitio para la firma: la marca, ByteRange con UNKNOWN y, detrás, Contents con HOLE_SIZE bytes a
 * cero. `stamp` pide el sello de una huella.
 */
export const signPdf = async (
    prepared: Uint8Array,
    { certificate, secretKey }: { certificate: Uint8Array; secretKey: Uint8Array },
    stamp: (imprint: Uint8Array) => Promise<Uint8Array>,
): Promise<Uint8Array> => {
    const text = textOf(prepared);
    const placeholder = `${BYTE_RANGE} [ 0 ${UNKNOWN} ${UNKNOWN} ${UNKNOWN} ]`;
    const range = text.indexOf(placeholder);
    const digits = HOLE_SIZE * 2;
    const start = text.indexOf(`<${'0'.repeat(digits)}>`, range);
    if (range < 0 || start < 0 || text.split(BYTE_RANGE).length !== 2) throw new Error('There is no place to sign');

    const pdf = new Uint8Array(prepared);
    const end = start + digits + 2;
    pdf.set(utf8ToBytes(`${BYTE_RANGE} [ 0 ${start} ${end} ${pdf.length - end} ]`.padEnd(placeholder.length)), range);

    const cms = { type: DATA, digest: digestOf(pdf, start, end), certificate };
    const signature = signCms(cms, secretKey);
    const timestamp = await stamp(imprintOf(signature));
    if (!readTimestamp(timestamp, signature)) throw new Error('The timestamp is not for this signature');
    const encoded = encodeCms({ ...cms, content: null, signature, timestamp });
    if (encoded.length > HOLE_SIZE) throw new Error('The signature does not fit');
    pdf.set(utf8ToBytes(fill(encoded, digits)), start + 1);
    return pdf;
};
