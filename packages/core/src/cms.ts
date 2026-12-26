import { sha256, sha512 } from '@noble/hashes/sha2.js';
import {
    Attribute,
    CertificateChoices,
    CertificateSet,
    ContentInfo,
    DigestAlgorithmIdentifiers,
    EncapsulatedContent,
    EncapsulatedContentInfo,
    IssuerAndSerialNumber,
    SignedData,
    SignerIdentifier,
    SignerInfo,
    SignerInfos,
} from '@peculiar/asn1-cms';
import { AsnConvert, AsnObjectIdentifierConverter, OctetString } from '@peculiar/asn1-schema';
import { AlgorithmIdentifier, Certificate } from '@peculiar/asn1-x509';
import { sign, verify } from './pqc.js';
import { algorithm, NO_CONTEXT, readCertificate, readPersonCertificate } from './x509.js';

// Firmas CMS con ML-DSA-65 (RFC 5652 y RFC 9882), con los atributos que pide CAdES. Solo se escribe una forma, y solo se acepta
// esa: al leer se vuelve a construir con lo leído y tiene que dar los mismos bytes. Así nada puede cambiar sin que se note.

const SIGNED_DATA = '1.2.840.113549.1.7.2';
const CONTENT_TYPE = '1.2.840.113549.1.9.3';
const MESSAGE_DIGEST = '1.2.840.113549.1.9.4';
const TIMESTAMP = '1.2.840.113549.1.9.16.2.14';
const SIGNING_CERTIFICATE = '1.2.840.113549.1.9.16.2.47';
const SHA_512 = '2.16.840.1.101.3.4.2.3';

/** El tipo de unos bytes cualesquiera, como los de un documento. */
export const DATA = '1.2.840.113549.1.7.1';

export interface Cms {
    /** El tipo de lo firmado. */
    type: string;
    /** null, si lo firmado va aparte. */
    content: Uint8Array | null;
    /** El SHA-512 de lo firmado. */
    digest: Uint8Array;
    /** El de quien firma, entero. */
    certificate: Uint8Array;
    signature: Uint8Array;
    /** El sello de tiempo de la firma. Va fuera de lo firmado, porque se pone después. */
    timestamp: Uint8Array | null;
}
type ToSign = Pick<Cms, 'type' | 'digest' | 'certificate'>;

export const buffer = (bytes: Uint8Array): ArrayBuffer => new Uint8Array(bytes).buffer;
export const der = (value: unknown): Uint8Array => new Uint8Array(AsnConvert.serialize(value));
export const sha512Algorithm = () => new AlgorithmIdentifier({ algorithm: SHA_512 });
export const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
    a.length === b.length && a.every((byte, i) => byte === b[i]);

const SEQUENCE = 0x30;
const SET = 0x31;
const OCTETS = 0x04;

/** Un valor DER con su etiqueta y su longitud. */
const wrap = (tag: number, ...parts: Uint8Array[]): Uint8Array => {
    const length = parts.reduce((total, part) => total + part.length, 0);
    const size = length < 0x80 ? [length] : length < 0x100 ? [0x81, length] : [0x82, length >> 8, length & 0xff];
    return new Uint8Array([tag, ...size, ...parts.flatMap((part) => [...part])]);
};

const compare = (a: Uint8Array, b: Uint8Array): number => {
    const at = a.findIndex((byte, i) => byte !== b[i]);
    return at < 0 ? a.length - b.length : a[at] - (b[at] ?? -1);
};

/** Lo que de verdad se firma: el tipo, el resumen de lo firmado y con qué certificado. En el orden del DER. */
const signedAttributes = ({ type, digest, certificate }: ToSign): Attribute[] =>
    [
        [CONTENT_TYPE, new Uint8Array(AsnObjectIdentifierConverter.toASN(type).toBER())],
        [MESSAGE_DIGEST, wrap(OCTETS, digest)],
        // SigningCertificateV2: el certificado va atado a la firma y no se puede cambiar por otro con la misma clave.
        [SIGNING_CERTIFICATE, wrap(SEQUENCE, wrap(SEQUENCE, wrap(SEQUENCE, wrap(OCTETS, sha256(certificate)))))],
    ]
        .map(
            ([attrType, value]) =>
                new Attribute({ attrType: attrType as string, attrValues: [buffer(value as Uint8Array)] }),
        )
        .sort((a, b) => compare(der(a), der(b)));

const toSign = (cms: ToSign): Uint8Array => wrap(SET, ...signedAttributes(cms).map(der));

export const encodeCms = (cms: Cms): Uint8Array => {
    const certificate = AsnConvert.parse(cms.certificate, Certificate);
    const { issuer, serialNumber } = certificate.tbsCertificate;
    const signer = new SignerInfo({
        version: 1,
        sid: new SignerIdentifier({ issuerAndSerialNumber: new IssuerAndSerialNumber({ issuer, serialNumber }) }),
        digestAlgorithm: sha512Algorithm(),
        signedAttrs: signedAttributes(cms),
        signatureAlgorithm: algorithm(),
        signature: new OctetString(buffer(cms.signature)),
        ...(cms.timestamp && {
            unsignedAttrs: [new Attribute({ attrType: TIMESTAMP, attrValues: [buffer(cms.timestamp)] })],
        }),
    });
    const data = new SignedData({
        version: cms.type === DATA ? 1 : 3,
        digestAlgorithms: new DigestAlgorithmIdentifiers([sha512Algorithm()]),
        encapContentInfo: new EncapsulatedContentInfo({
            eContentType: cms.type,
            ...(cms.content && {
                eContent: new EncapsulatedContent({ single: new OctetString(buffer(cms.content)) }),
            }),
        }),
        certificates: new CertificateSet([new CertificateChoices({ certificate })]),
        signerInfos: new SignerInfos([signer]),
    });
    return der(new ContentInfo({ contentType: SIGNED_DATA, content: AsnConvert.serialize(data) }));
};

export const signCms = (cms: ToSign, secretKey: Uint8Array): Uint8Array =>
    sign(toSign(cms), secretKey, { context: NO_CONTEXT });

/** Con lo firmado dentro y sin sello. */
export const createCms = (
    { content, ...rest }: { type: string; content: Uint8Array; certificate: Uint8Array },
    secretKey: Uint8Array,
): Uint8Array => {
    const cms = { ...rest, digest: sha512(content) };
    return encodeCms({ ...cms, content, signature: signCms(cms, secretKey), timestamp: null });
};

/** Lo firmado, si la firma es del certificado que lleva dentro; de quién es y si es de fiar se decide fuera. */
export const readCms = (bytes: Uint8Array): Cms | null => {
    try {
        const data = AsnConvert.parse(AsnConvert.parse(bytes, ContentInfo).content, SignedData);
        const certificate = data.certificates?.[0]?.certificate;
        const content = data.encapContentInfo.eContent?.single;
        const signer = data.signerInfos[0];
        const digest = signer?.signedAttrs?.find(({ attrType }) => attrType === MESSAGE_DIGEST)?.attrValues[0];
        const timestamp = signer?.unsignedAttrs?.[0]?.attrValues[0];
        if (!certificate || !digest) return null;

        const cms: Cms = {
            type: data.encapContentInfo.eContentType,
            content: content ? new Uint8Array(content.buffer) : null,
            // Sin la etiqueta y la longitud.
            digest: content ? sha512(new Uint8Array(content.buffer)) : new Uint8Array(digest).slice(2),
            certificate: der(certificate),
            signature: new Uint8Array(signer.signature.buffer),
            timestamp: timestamp ? new Uint8Array(timestamp) : null,
        };
        const info = readCertificate(cms.certificate) ?? readPersonCertificate(cms.certificate);
        const valid =
            info && sameBytes(encodeCms(cms), bytes) && verify(cms.signature, toSign(cms), info.publicKey, NO_CONTEXT);
        return valid ? cms : null;
    } catch {
        return null;
    }
};
