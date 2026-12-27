import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { generateKeyPair, type KeyPair, sign, verify } from './pqc.js';

// Lo que comparten el emisor y la cartera: OpenID4VCI 1.0 con código pre-autorizado y un formato de certificado propio.

/** Cuelga del dominio público. Con él delante, es el identificador del emisor. */
export const ISSUER_PATH = '/comun/api/public/issuer';
export const issuerUrlOf = (publicUrl: string): string => new URL(ISSUER_PATH, publicUrl).href;

export const CONFIGURATION_ID = 'empadronamiento';
/** El certificado con el que una persona firma documentos. */
export const SIGNATURE_ID = 'firma';
export const PRE_AUTHORIZED_CODE = 'urn:ietf:params:oauth:grant-type:pre-authorized_code';

export interface CredentialOffer {
    credential_issuer: string;
    credential_configuration_ids: string[];
    grants: { [PRE_AUTHORIZED_CODE]: { 'pre-authorized_code': string } };
}

/** El certificado como viaja a la cartera. Los bytes, en base64. */
export interface Credential {
    csv: string;
    organism: { code: string; name: string };
    /** Segundos; desde ese instante ya no vale. */
    expires_at: number;
    fields: { key: string; value: string; salt: string }[];
    signature: string;
    pdf: string;
}

/** Lo que la cartera entrega a la página: ella no se queda con el certificado. */
export type Delivery = Pick<Credential, 'csv' | 'expires_at' | 'pdf'>;
/** `noIdentity`, la cartera no tiene la de esa persona; `otherIdentity`, está abierta con la de otra. */
export type Receipt = Delivery | 'rejected' | 'failed' | 'noIdentity' | 'otherIdentity';

/** Lo que la página le pasa a la cartera para pedir algo: la oferta, y de quién es. */
export interface OfferRequest {
    offer: CredentialOffer;
    /** Quien se ha identificado con Cl@ve. */
    person: { idNumber: string; name: string };
}

/** Lo que la página le pasa a la cartera para demostrar un certificado sin dar el DNI. */
export interface PresentationRequest {
    /** El identificador del certificado. */
    document: string;
    /** Con el que se pidió: de él sale su clave. */
    holderNonce: string;
    /** El reto del enlace. */
    nonce: string;
}
export type Presented = { proof: string } | 'rejected' | 'failed' | 'noIdentity';

/** El certificado de firma, un X.509 en base64. La cartera se lo queda. */
export interface SignatureCredential {
    certificate: string;
}
export type Created = 'created' | 'rejected' | 'failed';

/** La de lo que la cartera pone en la página. La 3 no tenía identidades: no sabía de quién era lo que se le pedía. */
export const WALLET_VERSION = 4;

const KEY_PREFIX = 'cracoa-comun:holder-key:v1:';

/**
 * La clave a la que va ligado un certificado. Cada uno tiene la suya, para que no se relacionen entre sí, y la cartera no
 * guarda ninguna: sale de su semilla y del nonce con el que se pidió.
 */
export const certificateKeys = (seed: Uint8Array, nonce: string): KeyPair =>
    generateKeyPair(hkdf(sha256, seed, undefined, utf8ToBytes(KEY_PREFIX + nonce), 32));

// --- La prueba de posesión: la cartera demuestra que tiene la clave a la que irá ligado el certificado ---

const ISSUANCE = 'openid4vci-proof+jwt';
const PRESENTATION = 'comun-presentation+jwt';
const ALGORITHM = 'ML-DSA-65';
// JOSE firma con ML-DSA sin contexto: los usos los separa `typ`, que va firmado.
const CONTEXT = new Uint8Array();

const encode = (bytes: Uint8Array): string =>
    btoa(String.fromCharCode(...bytes))
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replaceAll('=', '');
const decode = (text: string): Uint8Array =>
    Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0));
const encodeJson = (value: unknown): string => encode(utf8ToBytes(JSON.stringify(value)));
const decodeJson = (text: string) => JSON.parse(new TextDecoder().decode(decode(text)));

type Signer = Pick<KeyPair, 'publicKey' | 'secretKey'>;

const createJwt = (
    typ: string,
    { publicKey, secretKey }: Signer,
    { issuer, ...claims }: { issuer: string; nonce: string; document?: string },
): string => {
    const jwk = { kty: 'AKP', alg: ALGORITHM, pub: encode(publicKey) };
    const payload = { aud: issuer, iat: Math.floor(Date.now() / 1000), ...claims };
    const content = `${encodeJson({ typ, alg: ALGORITHM, jwk })}.${encodeJson(payload)}`;
    return `${content}.${encode(sign(utf8ToBytes(content), secretKey, { context: CONTEXT }))}`;
};

const readJwt = (type: string, jwt: string, issuer: string) => {
    const [header, payload, signature, ...rest] = jwt.split('.');
    if (!header || !payload || !signature || rest.length > 0) return null;
    try {
        const { typ, alg, jwk } = decodeJson(header);
        const { aud, iat, nonce, document } = decodeJson(payload);
        if (typ !== type || alg !== ALGORITHM || jwk.kty !== 'AKP' || jwk.alg !== ALGORITHM) return null;
        // La antigüedad la limita el nonce: el reloj de la cartera puede ir mal.
        if (aud !== issuer || typeof iat !== 'number' || typeof nonce !== 'string') return null;

        const publicKey = decode(jwk.pub);
        const signed = verify(decode(signature), utf8ToBytes(`${header}.${payload}`), publicKey, CONTEXT);
        return signed ? { publicKey, nonce, document: document as unknown } : null;
    } catch {
        return null;
    }
};

export const createProof = (keys: Signer, claims: { issuer: string; nonce: string }): string =>
    createJwt(ISSUANCE, keys, claims);

/** La clave de quien la firma y el nonce que contesta; null si no vale para este emisor. */
export const readProof = (jwt: string, issuer: string): { publicKey: Uint8Array; nonce: string } | null =>
    readJwt(ISSUANCE, jwt, issuer);

/** Que quien contesta a un enlace tiene la clave del certificado. */
export const createPresentation = (keys: Signer, claims: { issuer: string; nonce: string; document: string }): string =>
    createJwt(PRESENTATION, keys, claims);

export const readPresentation = (
    jwt: string,
    issuer: string,
): { publicKey: Uint8Array; nonce: string; document: string } | null => {
    const read = readJwt(PRESENTATION, jwt, issuer);
    return read && typeof read.document === 'string' ? { ...read, document: read.document } : null;
};

const LINK_PREFIX = 'cracoa-comun:link:v1:';

/** Dónde se deja la respuesta a un reto. El servidor no conoce el reto hasta que alguien contesta. */
export const linkIdOf = (nonce: string): string => bytesToHex(sha256(utf8ToBytes(LINK_PREFIX + nonce)));
