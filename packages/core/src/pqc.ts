import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

// ponytail: noble no tiene auditoría independiente ni garantiza tiempo constante al firmar. Vale para el laboratorio;
// las claves de los organismos pueden firmar en el servidor con node:crypto, que da las mismas firmas.

/** El contexto separa los usos de una clave: una firma hecha para uno no vale en otro. */
export const ROOT_CONTEXT = new TextEncoder().encode('cracoa-comun:root:v1');
/** La inscripción de una entidad certificadora: el registrador firma su certificado completo. */
export const AUTHORITY_CONTEXT = new TextEncoder().encode('cracoa-comun:authority:v1');
/** Un documento público: el boletín firma el PDF completo. */
export const DOCUMENT_CONTEXT = new TextEncoder().encode('cracoa-comun:document:v1');

export interface KeyPair {
    /** 32 bytes: lo único que hay que guardar, las dos claves salen de aquí. */
    seed: Uint8Array;
    publicKey: Uint8Array;
    secretKey: Uint8Array;
}

export interface SignOptions {
    context: Uint8Array;
    /** `false` firma de forma determinista; por defecto, con aleatoriedad nueva en cada firma. */
    extraEntropy?: Uint8Array | false;
}

const PUBLIC_KEY_LENGTH = 1952;
const SIGNATURE_LENGTH = 3309;

export const generateKeyPair = (seed: Uint8Array = crypto.getRandomValues(new Uint8Array(32))): KeyPair => ({
    seed,
    ...ml_dsa65.keygen(seed),
});

export const sign = (message: Uint8Array, secretKey: Uint8Array, { context, extraEntropy }: SignOptions): Uint8Array =>
    ml_dsa65.sign(message, secretKey, {
        context,
        ...(extraEntropy !== undefined && { extraEntropy }),
    });

export const verify = (
    signature: Uint8Array,
    message: Uint8Array,
    publicKey: Uint8Array,
    context: Uint8Array,
): boolean =>
    // noble lanza un error con otras longitudes: lo que llega de fuera mal formado es, sin más, una firma no válida.
    signature.length === SIGNATURE_LENGTH &&
    publicKey.length === PUBLIC_KEY_LENGTH &&
    ml_dsa65.verify(signature, message, publicKey, { context });
