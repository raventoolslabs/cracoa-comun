import { sha256 } from '@noble/hashes/sha2.js';
import { AsnConvert, OctetString } from '@peculiar/asn1-schema';
import {
    AlgorithmIdentifier,
    AttributeTypeAndValue,
    AttributeValue,
    AuthorityKeyIdentifier,
    BasicConstraints,
    Certificate,
    ExtendedKeyUsage,
    Extension,
    Extensions,
    id_ce_authorityKeyIdentifier,
    id_ce_basicConstraints,
    id_ce_extKeyUsage,
    id_ce_keyUsage,
    id_ce_subjectKeyIdentifier,
    id_kp_timeStamping,
    KeyIdentifier,
    KeyUsage,
    KeyUsageFlags,
    Name,
    RelativeDistinguishedName,
    SubjectKeyIdentifier,
    SubjectPublicKeyInfo,
    TBSCertificate,
    Validity,
    Version,
} from '@peculiar/asn1-x509';
import { parseIdNumber } from './disclosure.js';
import { sign, verify } from './pqc.js';

// Certificados X.509 con ML-DSA-65 (RFC 9881). La firma es la nuestra (pqc); la librería solo escribe y lee el DER, así
// que se comprueban igual en un navegador que aún no conozca ML-DSA.

const ML_DSA_65 = '2.16.840.1.101.3.4.3.18';
const COMMON_NAME = '2.5.4.3';
const SERIAL_NUMBER = '2.5.4.5';
const ORGANIZATIONAL_UNIT = '2.5.4.11';
// Donde los certificados de sello llevan el identificador de la entidad: aquí, el código DIR3.
const ORGANIZATION_IDENTIFIER = '2.5.4.97';
// Donde los certificados de persona llevan el DNI o NIE, con este prefijo (ETSI EN 319 412-1).
const ID_PREFIX = 'IDCES-';
const LEGAL_NOTICE = 'PRUEBA, SIN VALIDEZ LEGAL';
// El que manda la RFC 9881: así los valida también OpenSSL.
export const NO_CONTEXT = new Uint8Array();

export interface CertificateHolder {
    code: string;
    name: string;
}

export interface Person {
    /** DNI o NIE, ya normalizado. */
    idNumber: string;
    name: string;
}

export interface CertificateRequest {
    subject: CertificateHolder | Person;
    publicKey: Uint8Array;
    issuer: CertificateHolder & { publicKey: Uint8Array; secretKey: Uint8Array };
    notBefore: Date;
    notAfter: Date;
    /** De entidad certificadora: puede firmar otros certificados, pero no crear más entidades. */
    isAuthority?: boolean;
    /** Solo para poner la fecha a las firmas (RFC 3161). */
    isTimestamper?: boolean;
}

export interface CertificateInfo {
    subject: CertificateHolder;
    issuer: CertificateHolder;
    publicKey: Uint8Array;
    notBefore: Date;
    notAfter: Date;
    isAuthority: boolean;
    isTimestamper: boolean;
}

/** La huella de una clave: la que se publica fuera de la red para compararla. */
export const fingerprintOf = (publicKey: Uint8Array): string =>
    Array.from(sha256(publicKey), (byte) => byte.toString(16).padStart(2, '0')).join('');

export const algorithm = () => new AlgorithmIdentifier({ algorithm: ML_DSA_65 });

// Una persona no lleva código de organismo, ni un organismo DNI: al leerlos, uno no puede pasar por el otro.
const nameOf = (holder: CertificateHolder | Person): Name =>
    new Name(
        [
            [ORGANIZATIONAL_UNIT, LEGAL_NOTICE],
            'code' in holder
                ? [ORGANIZATION_IDENTIFIER, holder.code]
                : [SERIAL_NUMBER, `${ID_PREFIX}${holder.idNumber}`],
            [COMMON_NAME, holder.name],
        ].map(
            ([type, utf8String]) =>
                new RelativeDistinguishedName([
                    new AttributeTypeAndValue({ type, value: new AttributeValue({ utf8String }) }),
                ]),
        ),
    );

const extension = (extnID: string, value: unknown, critical = false): Extension =>
    new Extension({ extnID, critical, extnValue: new OctetString(AsnConvert.serialize(value)) });

const keyIdentifier = (publicKey: Uint8Array): ArrayBuffer => sha256(publicKey).slice(0, 20).buffer as ArrayBuffer;

export const serialNumber = (): ArrayBuffer => {
    const serial = crypto.getRandomValues(new Uint8Array(16));
    // Positivo y sin ceros delante, como pide el DER.
    serial[0] = (serial[0] & 0x7f) | 0x40;
    return serial.buffer;
};

export const issueCertificate = (request: CertificateRequest): Uint8Array => {
    const { subject, publicKey, issuer, notBefore, notAfter, isAuthority = false, isTimestamper = false } = request;
    const usage = isAuthority
        ? KeyUsageFlags.keyCertSign | KeyUsageFlags.cRLSign
        : KeyUsageFlags.digitalSignature | KeyUsageFlags.nonRepudiation;

    const tbsCertificate = new TBSCertificate({
        version: Version.v3,
        serialNumber: serialNumber(),
        signature: algorithm(),
        issuer: nameOf(issuer),
        validity: new Validity({ notBefore, notAfter }),
        subject: nameOf(subject),
        subjectPublicKeyInfo: new SubjectPublicKeyInfo({
            algorithm: algorithm(),
            subjectPublicKey: new Uint8Array(publicKey).buffer,
        }),
        extensions: new Extensions([
            extension(
                id_ce_basicConstraints,
                new BasicConstraints(isAuthority ? { cA: true, pathLenConstraint: 0 } : {}),
                true,
            ),
            extension(id_ce_keyUsage, new KeyUsage(usage), true),
            ...(isTimestamper ? [extension(id_ce_extKeyUsage, new ExtendedKeyUsage([id_kp_timeStamping]), true)] : []),
            extension(id_ce_subjectKeyIdentifier, new SubjectKeyIdentifier(keyIdentifier(publicKey))),
            extension(
                id_ce_authorityKeyIdentifier,
                new AuthorityKeyIdentifier({ keyIdentifier: new KeyIdentifier(keyIdentifier(issuer.publicKey)) }),
            ),
        ]),
    });

    const signed = new Uint8Array(AsnConvert.serialize(tbsCertificate));
    const signature = sign(signed, issuer.secretKey, { context: NO_CONTEXT });
    return new Uint8Array(
        AsnConvert.serialize(
            new Certificate({
                tbsCertificate,
                signatureAlgorithm: algorithm(),
                signatureValue: new Uint8Array(signature).buffer,
            }),
        ),
    );
};

/** El certificado como fichero de texto, que es como se intercambia. */
export const toPem = (der: Uint8Array): string =>
    `-----BEGIN CERTIFICATE-----\n${btoa(String.fromCharCode(...der)).replace(/.{64}(?=.)/g, '$&\n')}\n-----END CERTIFICATE-----\n`;

/** El primer certificado de un fichero PEM, o null si no hay ninguno. */
export const fromPem = (text: string): Uint8Array | null => {
    const body = /-----BEGIN CERTIFICATE-----([A-Za-z0-9+/=\s]+)-----END CERTIFICATE-----/.exec(text)?.[1];
    try {
        return body ? Uint8Array.from(atob(body.replace(/\s/g, '')), (char) => char.charCodeAt(0)) : null;
    } catch {
        return null;
    }
};

const attributesOf = (name: Name, type: string): string[] =>
    name.flatMap((part) => part.filter((item) => item.type === type)).map(({ value }) => value.toString());

const attributeOf = (name: Name, type: string): string => {
    const found = attributesOf(name, type);
    if (found.length !== 1) throw new Error(`Expected one ${type}`);
    return found[0];
};

const holderOf = (name: Name): CertificateHolder => ({
    code: attributeOf(name, ORGANIZATION_IDENTIFIER),
    name: attributeOf(name, COMMON_NAME),
});

const parse = (der: Uint8Array) => {
    const { tbsCertificate: tbs } = AsnConvert.parse(der, Certificate);
    if (tbs.subjectPublicKeyInfo.algorithm.algorithm !== ML_DSA_65) throw new Error('Not an ML-DSA-65 key');
    const read = <T>(id: string, type: new () => T): T | undefined => {
        const found = tbs.extensions?.find(({ extnID }) => extnID === id);
        return found && AsnConvert.parse(found.extnValue.buffer, type);
    };
    return {
        tbs,
        issuer: holderOf(tbs.issuer),
        publicKey: new Uint8Array(tbs.subjectPublicKeyInfo.subjectPublicKey),
        notBefore: tbs.validity.notBefore.getTime(),
        notAfter: tbs.validity.notAfter.getTime(),
        isAuthority: Boolean(read(id_ce_basicConstraints, BasicConstraints)?.cA),
        purposes: read(id_ce_extKeyUsage, ExtendedKeyUsage),
    };
};

/** Lo que dice el certificado de un organismo, sin comprobar su firma; null si no es uno de ML-DSA-65 bien formado. */
export const readCertificate = (der: Uint8Array): CertificateInfo | null => {
    try {
        const { tbs, purposes, ...info } = parse(der);
        return {
            subject: holderOf(tbs.subject),
            ...info,
            // Ese uso y ninguno más, como manda la RFC 3161.
            isTimestamper: purposes?.length === 1 && purposes[0] === id_kp_timeStamping,
        };
    } catch {
        return null;
    }
};

export interface PersonCertificateInfo {
    subject: Person;
    issuer: CertificateHolder;
    /** 16 bytes aleatorios. */
    serial: Uint8Array;
    publicKey: Uint8Array;
    notBefore: Date;
    notAfter: Date;
}

/** Lo mismo, del certificado de firma de una persona. El de un organismo no vale. */
export const readPersonCertificate = (der: Uint8Array): PersonCertificateInfo | null => {
    try {
        const { tbs, isAuthority, purposes, ...info } = parse(der);
        const id = attributeOf(tbs.subject, SERIAL_NUMBER);
        const idNumber = id.slice(ID_PREFIX.length);
        const known = id.startsWith(ID_PREFIX) && parseIdNumber(idNumber) === idNumber;
        const isOrganism = attributesOf(tbs.subject, ORGANIZATION_IDENTIFIER).length > 0;
        if (!known || isOrganism || isAuthority || purposes) return null;
        const subject = { idNumber, name: attributeOf(tbs.subject, COMMON_NAME) };
        return { subject, serial: new Uint8Array(tbs.serialNumber), ...info };
    } catch {
        return null;
    }
};

/** Si lo firmó el dueño de otro certificado, que tiene que ser de entidad certificadora. */
export const isIssuedBy = (der: Uint8Array, issuerDer: Uint8Array): boolean => {
    const certificate = readCertificate(der) ?? readPersonCertificate(der);
    const issuer = readCertificate(issuerDer);
    if (!certificate || !issuer?.isAuthority || certificate.issuer.code !== issuer.subject.code) return false;

    const { tbsCertificateRaw, tbsCertificate, signatureAlgorithm, signatureValue } = AsnConvert.parse(
        der,
        Certificate,
    );
    return (
        tbsCertificateRaw !== undefined &&
        signatureAlgorithm.algorithm === ML_DSA_65 &&
        tbsCertificate.signature.algorithm === ML_DSA_65 &&
        verify(new Uint8Array(signatureValue), new Uint8Array(tbsCertificateRaw), issuer.publicKey, NO_CONTEXT)
    );
};
