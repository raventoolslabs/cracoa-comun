import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { type Disclosure, rootFromDisclosure } from './disclosure.js';
import { AUTHORITY_CONTEXT, DOCUMENT_CONTEXT, ROOT_CONTEXT, verify } from './pqc.js';
import type { PdfSignature } from './pdf-signature.js';
import { signingEntry } from './signing.js';
import { readTimestamp } from './timestamp.js';
import { type CertificateInfo, isIssuedBy, type Person, readCertificate, readPersonCertificate } from './x509.js';

// Las comprobaciones que hace quien verifica, con lo que da la red. El contrato solo controla quién escribe: que las firmas
// valgan se decide aquí.

type Hex = `0x${string}`;

/** Una clave como la guarda TrustRegistry: vale en [validFrom, validUntil), con 0 si sigue abierta. */
export interface RegisteredKey {
    certificate: Hex;
    endorsement: Hex;
    validFrom: bigint;
    validUntil: bigint;
}

export interface KeyOwner {
    /** Los 9 caracteres DIR3. */
    code: string;
    keys: readonly RegisteredKey[];
}

const bytes = (hex: Hex): Uint8Array => hexToBytes(hex.slice(2));

export const keyAt = <K extends RegisteredKey>(keys: readonly K[], at: bigint): K | null =>
    keys.find(({ validFrom, validUntil }) => validFrom <= at && (validUntil === 0n || at < validUntil)) ?? null;

const readFor = (code: string, key: RegisteredKey, at: bigint): CertificateInfo | null => {
    const info = readCertificate(bytes(key.certificate));
    const time = Number(at) * 1000;
    return info?.subject.code === code && info.notBefore.getTime() <= time && time <= info.notAfter.getTime()
        ? info
        : null;
};

/** La clave de una entidad certificadora en un momento, si el registrador firmó su inscripción. */
export const acceptedAuthorityKey = (
    authority: KeyOwner,
    registrar: KeyOwner,
    at: bigint,
): { certificate: Uint8Array } | null => {
    const key = keyAt(authority.keys, at);
    if (!key || !readFor(authority.code, key, at)?.isAuthority) return null;

    const registrarKey = keyAt(registrar.keys, key.validFrom);
    const signer = registrarKey && readFor(registrar.code, registrarKey, key.validFrom);
    const certificate = bytes(key.certificate);
    return signer && verify(bytes(key.endorsement), certificate, signer.publicKey, AUTHORITY_CONTEXT)
        ? { certificate }
        : null;
};

/** La clave de un organismo en un momento, si la certificó una entidad aceptada cuando se inscribió. */
export const trustedOrganismKey = (
    organism: KeyOwner,
    authority: KeyOwner,
    registrar: KeyOwner,
    at: bigint,
): Uint8Array | null => {
    const key = keyAt(organism.keys, at);
    const info = key && readFor(organism.code, key, at);
    const issuer = key && acceptedAuthorityKey(authority, registrar, key.validFrom);
    return info && issuer && isIssuedBy(bytes(key.certificate), issuer.certificate) ? info.publicKey : null;
};

/**
 * La fecha de una firma, si la puso un servicio con una clave en vigor entonces y certificada para eso. `tsa` es quien dice el
 * certificado del sello.
 */
export const trustedTime = (
    token: Uint8Array,
    signature: Uint8Array,
    { tsa, authority, registrar }: { tsa: KeyOwner; authority: KeyOwner; registrar: KeyOwner },
): Date | null => {
    const stamp = readTimestamp(token, signature);
    if (!stamp) return null;
    const at = BigInt(stamp.time.getTime() / 1000);
    const registered = keyAt(tsa.keys, at);
    const same = registered && bytesToHex(stamp.certificate) === registered.certificate.slice(2).toLowerCase();
    if (!same || !readCertificate(stamp.certificate)?.isTimestamper) return null;
    return trustedOrganismKey(tsa, authority, registrar, at) && stamp.time;
};

/** Qué falla: el documento no es el registrado, no lo firmó su organismo o nadie responde de esa clave. */
export type Failure = 'content' | 'issuer' | 'signature';

export interface AnnouncementEvidence {
    csv: string;
    pdf: Uint8Array;
    signature: Uint8Array | null;
    /** Lo que dice DocumentRegistry. */
    document: { csv: string; contentHash: Hex; registeredAt: bigint };
    organism: KeyOwner;
    authority: KeyOwner;
    registrar: KeyOwner;
}

export const checkAnnouncement = (evidence: AnnouncementEvidence): Failure | null => {
    const { csv, pdf, signature, document, organism, authority, registrar } = evidence;
    const hash = bytes(document.contentHash);
    if (document.csv !== csv || !sha256(pdf).every((byte, i) => byte === hash[i])) return 'content';

    const publicKey = trustedOrganismKey(organism, authority, registrar, document.registeredAt);
    if (!publicKey) return 'issuer';
    return signature && verify(signature, pdf, publicKey, DOCUMENT_CONTEXT) ? null : 'signature';
};

export interface CertificateEvidence {
    /** De quién tiene que ser, calculado por quien comprueba: el código del DNI o NIE con el CSV, o la huella de la clave. */
    owner: { key: 'dni_code' | 'holder_key'; value: string };
    disclosures: readonly Disclosure[];
    /** La del organismo sobre la raíz. */
    signature: Uint8Array;
    /** Lo que dice DocumentRegistry. */
    document: { contentHash: Hex; registeredAt: bigint };
    organism: KeyOwner;
    authority: KeyOwner;
    registrar: KeyOwner;
}

/** El municipio y el titular son los del certificado registrado, y lo firmó un organismo de confianza. */
export const checkCertificate = (evidence: CertificateEvidence): Failure | null => {
    const { owner, disclosures, signature, document, organism, authority, registrar } = evidence;
    const root = bytes(document.contentHash);
    const complete = ['municipality', owner.key].every((name, i) => disclosures[i]?.key === name);
    const proven = disclosures.every((item) => rootFromDisclosure(item)?.every((byte, i) => byte === root[i]));
    if (!complete || !proven || disclosures[1].value !== owner.value) return 'content';

    const publicKey = trustedOrganismKey(organism, authority, registrar, document.registeredAt);
    if (!publicKey) return 'issuer';
    return verify(signature, root, publicKey, ROOT_CONTEXT) ? null : 'signature';
};

export interface SignatureEvidence extends PdfSignature {
    /** Lo que dice DocumentRegistry del certificado de quien firma. */
    document: { contentHash: Hex; registeredAt: bigint; expiresAt: bigint; revokedAt: bigint };
    /** Quien lo registró, que es quien puede anularlo. */
    organism: KeyOwner;
    /** Quien lo emitió, que certifica también a ese organismo. */
    authority: KeyOwner;
    /** Quien puso la fecha, y quien lo certifica. */
    tsa: KeyOwner;
    tsaAuthority: KeyOwner;
    registrar: KeyOwner;
}

/**
 * Quién firmó y cuándo, si su firma estaba activa entonces. `untrusted`: nadie de confianza responde de la persona o de la
 * fecha. `inactive`: se firmó con ella anulada o caducada.
 */
export const checkSignature = (
    evidence: SignatureEvidence,
): { person: Person; time: Date } | 'untrusted' | 'inactive' => {
    const { certificate, signature, timestamp, document, organism, authority, tsa, tsaAuthority, registrar } = evidence;
    const time = trustedTime(timestamp, signature, { tsa, authority: tsaAuthority, registrar });
    const info = readPersonCertificate(certificate);
    const entry = signingEntry(certificate);
    const issuer = acceptedAuthorityKey(authority, registrar, document.registeredAt);
    if (!time || !info || !entry || !issuer) return 'untrusted';

    const registered = bytesToHex(entry.root) === document.contentHash.slice(2).toLowerCase();
    const responsible = trustedOrganismKey(organism, authority, registrar, document.registeredAt);
    if (!registered || !responsible || !isIssuedBy(certificate, issuer.certificate)) return 'untrusted';

    const at = BigInt(time.getTime() / 1000);
    const active = info.notBefore <= time && at < document.expiresAt && time < info.notAfter;
    if (!active || (document.revokedAt !== 0n && at >= document.revokedAt)) return 'inactive';
    return { person: info.subject, time };
};

// --- El contenido de un anuncio, dentro de su PDF ---

export interface PrintedAnnouncement {
    /** `<n>/<año>` */
    number: string;
    /** AAAA-MM-DD */
    publishedOn: string;
    title: string;
    body: string;
    fingerprints: { label: string; value: string }[];
    csv: string;
    publicUrl: string;
}

const NAMESPACE = 'https://github.com/raventoolslabs/cracoa-comun/ns/1.0/';

/**
 * El contenido como metadato XMP, que en un PDF va sin comprimir. Así la web enseña lo que lee del PDF que acaba de
 * comprobar, y no un texto aparte que nadie ha firmado.
 */
export const announcementXmp = (announcement: PrintedAnnouncement): string => {
    // Solo ASCII y sin nada que XML tenga que escapar: se encuentra tal cual entre los bytes del PDF.
    const json = JSON.stringify(announcement).replace(
        /[^\x20-\x7e]|[<>&]/g,
        (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
    );
    return `<rdf:Description rdf:about="" xmlns:comun="${NAMESPACE}"><comun:announcement>${json}</comun:announcement></rdf:Description>`;
};

/** Solo dice algo de un PDF ya comprobado. */
export const readAnnouncement = (pdf: Uint8Array): PrintedAnnouncement | null => {
    const found = [
        ...new TextDecoder('latin1').decode(pdf).matchAll(/<comun:announcement>([^<]*)<\/comun:announcement>/g),
    ];
    try {
        return found.length === 1 ? (JSON.parse(found[0][1]) as PrintedAnnouncement) : null;
    } catch {
        return null;
    }
};
