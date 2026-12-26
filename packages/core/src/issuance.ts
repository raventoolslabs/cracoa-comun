import { utf8ToBytes } from '@noble/hashes/utils.js';
import { type KeyPair, sign, verify } from './pqc.js';

// Lo que comparten el emisor y la cartera: OpenID4VCI 1.0 con código pre-autorizado y un formato de certificado propio.

/** Cuelga del dominio público. Con él delante, es el identificador del emisor. */
export const ISSUER_PATH = '/comun/api/public/issuer';
export const issuerUrlOf = (publicUrl: string): string => new URL(ISSUER_PATH, publicUrl).href;

export const CONFIGURATION_ID = 'empadronamiento';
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
export type Receipt = Delivery | 'rejected' | 'failed';

/** La de lo que la cartera pone en la página. La anterior, sin número, guardaba los certificados y no los entregaba. */
export const WALLET_VERSION = 2;

// --- La prueba de posesión: la cartera demuestra que tiene la clave a la que irá ligado el certificado ---

const TYPE = 'openid4vci-proof+jwt';
const ALGORITHM = 'ML-DSA-65';
// JOSE firma con ML-DSA sin contexto. La clave de la cartera no firma nada más.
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

export const createProof = (
    { publicKey, secretKey }: Pick<KeyPair, 'publicKey' | 'secretKey'>,
    { issuer, nonce }: { issuer: string; nonce: string },
): string => {
    const jwk = { kty: 'AKP', alg: ALGORITHM, pub: encode(publicKey) };
    const payload = { aud: issuer, iat: Math.floor(Date.now() / 1000), nonce };
    const content = `${encodeJson({ typ: TYPE, alg: ALGORITHM, jwk })}.${encodeJson(payload)}`;
    return `${content}.${encode(sign(utf8ToBytes(content), secretKey, { context: CONTEXT }))}`;
};

/** La clave de quien la firma y el nonce que contesta; null si no vale para este emisor. */
export const readProof = (jwt: string, issuer: string): { publicKey: Uint8Array; nonce: string } | null => {
    const [header, payload, signature, ...rest] = jwt.split('.');
    if (!header || !payload || !signature || rest.length > 0) return null;
    try {
        const { typ, alg, jwk } = decodeJson(header);
        const { aud, iat, nonce } = decodeJson(payload);
        if (typ !== TYPE || alg !== ALGORITHM || jwk.kty !== 'AKP' || jwk.alg !== ALGORITHM) return null;
        // La antigüedad la limita el nonce: el reloj de la cartera puede ir mal.
        if (aud !== issuer || typeof iat !== 'number' || typeof nonce !== 'string') return null;

        const publicKey = decode(jwk.pub);
        const signed = verify(decode(signature), utf8ToBytes(`${header}.${payload}`), publicKey, CONTEXT);
        return signed ? { publicKey, nonce } : null;
    } catch {
        return null;
    }
};
