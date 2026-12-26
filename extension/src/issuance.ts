import { parseCsv } from '@comun/core/csv';
import { CERTIFICATE_KEYS, type CertificateKey, type Field, rootOf } from '@comun/core/disclosure';
import {
    certificateKeys,
    CONFIGURATION_ID,
    createProof,
    type Credential,
    type CredentialOffer,
    PRE_AUTHORIZED_CODE,
} from '@comun/core/issuance';
import type { KeyPair } from '@comun/core/pqc';
import { fingerprintOf } from '@comun/core/x509';

/** El código de la oferta; null si no es de este emisor o no es de un certificado que se sepa pedir. */
export const readOffer = (value: unknown, issuer: string): string | null => {
    const offer = value as Partial<CredentialOffer> | null;
    const code = offer?.grants?.[PRE_AUTHORIZED_CODE]?.['pre-authorized_code'];
    const known = offer?.credential_issuer === issuer && offer.credential_configuration_ids?.[0] === CONFIGURATION_ID;
    return known && typeof code === 'string' && code.length <= 200 ? code : null;
};

const request = async (url: string, init?: RequestInit) => {
    const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(30_000), ...init });
    if (!response.ok) throw new Error(`The issuer answered ${response.status}`);
    return response.json();
};

/** Un documento de metadatos, que va entre el dominio y la ruta del emisor. */
const metadata = (issuer: string, name: string) => {
    const { origin, pathname } = new URL(issuer);
    return request(`${origin}/.well-known/${name}${pathname}`);
};

const fieldsOf = ({ fields }: Credential): Field<CertificateKey>[] =>
    fields.map(({ key, value, salt }) => ({
        key: key as CertificateKey,
        value,
        salt: Uint8Array.from(atob(salt), (char) => char.charCodeAt(0)),
    }));

/** Es el certificado que se esperaba, y va ligado a esta cartera. */
const isMine = (credential: Credential, { publicKey }: Pick<KeyPair, 'publicKey'>): boolean => {
    const fields = fieldsOf(credential);
    rootOf(fields);
    return (
        parseCsv(credential.csv) === credential.csv &&
        fields.length === CERTIFICATE_KEYS.length &&
        fields.every(({ key }, i) => key === CERTIFICATE_KEYS[i]) &&
        fields.find(({ key }) => key === 'holder_key')?.value === fingerprintOf(publicKey)
    );
};

/** Canjea la oferta por el certificado, con OpenID4VCI 1.0. */
export const claim = async (issuer: string, code: string, seed: Uint8Array): Promise<Credential> => {
    const [about, server] = await Promise.all([
        metadata(issuer, 'openid-credential-issuer'),
        metadata(issuer, 'oauth-authorization-server'),
    ]);
    const endpoints: string[] = [server.token_endpoint, about.nonce_endpoint, about.credential_endpoint];
    if (about.credential_issuer !== issuer || !endpoints.every((url) => url.startsWith(`${issuer}/`))) {
        throw new Error('The metadata is not of this issuer');
    }
    const [tokenUrl, nonceUrl, credentialUrl] = endpoints;

    const { access_token } = await request(tokenUrl, {
        method: 'POST',
        body: new URLSearchParams({ grant_type: PRE_AUTHORIZED_CODE, 'pre-authorized_code': code }),
    });
    const { c_nonce } = await request(nonceUrl, { method: 'POST' });
    const keys = certificateKeys(seed, c_nonce);
    const { credentials } = await request(credentialUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access_token}` },
        body: JSON.stringify({
            credential_configuration_id: CONFIGURATION_ID,
            proofs: { jwt: [createProof(keys, { issuer, nonce: c_nonce })] },
        }),
    });
    const credential: Credential = credentials[0].credential;
    if (!isMine(credential, keys)) throw new Error('This certificate is not for this wallet');
    return credential;
};
