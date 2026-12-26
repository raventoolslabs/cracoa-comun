import { parseCsv } from '@comun/core/csv';
import { CERTIFICATE_KEYS, type CertificateKey, type Field, rootOf } from '@comun/core/disclosure';
import {
    certificateKeys,
    CONFIGURATION_ID,
    createProof,
    type Credential,
    type CredentialOffer,
    PRE_AUTHORIZED_CODE,
    SIGNATURE_ID,
    type SignatureCredential,
} from '@comun/core/issuance';
import type { KeyPair } from '@comun/core/pqc';
import { fingerprintOf, readPersonCertificate } from '@comun/core/x509';

/** El código de la oferta; null si no es de este emisor o no es de ese certificado. */
export const readOffer = (value: unknown, issuer: string, configuration = CONFIGURATION_ID): string | null => {
    const offer = value as Partial<CredentialOffer> | null;
    const code = offer?.grants?.[PRE_AUTHORIZED_CODE]?.['pre-authorized_code'];
    const known = offer?.credential_issuer === issuer && offer.credential_configuration_ids?.[0] === configuration;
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

/** Canjea la oferta por el certificado, con OpenID4VCI 1.0. `keysOf`, la clave que se prueba, según el nonce. */
const redeem = async <T>(
    issuer: string,
    code: string,
    configuration: string,
    keysOf: (nonce: string) => Pick<KeyPair, 'publicKey' | 'secretKey'>,
): Promise<T> => {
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
    const { credentials } = await request(credentialUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access_token}` },
        body: JSON.stringify({
            credential_configuration_id: configuration,
            proofs: { jwt: [createProof(keysOf(c_nonce), { issuer, nonce: c_nonce })] },
        }),
    });
    return credentials[0].credential;
};

export const claim = async (issuer: string, code: string, seed: Uint8Array): Promise<Credential> => {
    let keys: KeyPair | undefined;
    const credential = await redeem<Credential>(
        issuer,
        code,
        CONFIGURATION_ID,
        (nonce) => (keys = certificateKeys(seed, nonce)),
    );
    if (!isMine(credential, keys!)) throw new Error('This certificate is not for this wallet');
    return credential;
};

/** El X.509 de la clave de firma. */
export const claimSignature = async (issuer: string, code: string, keys: KeyPair): Promise<Uint8Array> => {
    const { certificate } = await redeem<SignatureCredential>(issuer, code, SIGNATURE_ID, () => keys);
    const der = Uint8Array.from(atob(certificate), (char) => char.charCodeAt(0));
    const info = readPersonCertificate(der);
    if (!info || fingerprintOf(info.publicKey) !== fingerprintOf(keys.publicKey)) {
        throw new Error('This certificate is not for this wallet');
    }
    return der;
};
