import { concatBytes, hexToBytes } from '@noble/hashes/utils.js';
import type { Disclosure } from './disclosure.js';

// «Lleva más de 3 años en el padrón», demostrado sin enseñar la fecha. El programa está en stark/ (registered_before.rs).

/** El identificador del programa que genera la prueba: quien verifica no acepta otro. */
export const RESIDENCE_PROGRAM = hexToBytes('b879737ba7f5bbc3bab049d15bf36069152eaa665364c53f369e22144e217854');

const YEARS = 3;

/** El día en España, como YYYYMMDD. */
export const dayOf = (date: Date): number =>
    Number(date.toLocaleDateString('sv', { timeZone: 'Europe/Madrid' }).replaceAll('-', ''));

/** Hay que estar desde antes de este día (YYYYMMDD) para llevar más de 3 años. */
export const residenceLimit = (now: Date): number => dayOf(now) - YEARS * 10_000;

const int = (value: number): Uint8Array => {
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setUint32(0, value, true);
    return bytes;
};

/** La entrada del programa, con la fecha: solo la ve quien emite el certificado (Witness::encode en stark/tree). */
export const residenceWitness = ({ value, salt, index, path }: Disclosure, limit: number): Uint8Array =>
    concatBytes(new TextEncoder().encode(value), salt, int(index), int(limit), int(path.length), ...path);

/**
 * Si lo que publica una prueba ya verificada (la raíz del certificado y un límite) responde a la pregunta. Una de hace días sigue
 * valiendo: quien estaba antes de aquel límite está antes del de hoy.
 */
export const provesResidence = (journal: Uint8Array, root: Uint8Array, now: Date): boolean =>
    journal.length === 36 &&
    root.length === 32 &&
    root.every((byte, i) => byte === journal[i]) &&
    new DataView(journal.buffer, journal.byteOffset).getUint32(32, true) <= residenceLimit(now);
