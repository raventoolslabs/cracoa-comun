import { readPdfSignature } from '@comun/core/pdf-signature';
import { mayBeOnItsWay, signingEntry } from '@comun/core/signing';
import { readTimestamp } from '@comun/core/timestamp';
import { acceptedAuthorityKey, checkSignature } from '@comun/core/trust';
import { isIssuedBy, type Person, readCertificate, readPersonCertificate } from '@comun/core/x509';
import { hexToString } from 'viem';
import { readRecord, readRegistry } from './registry';

export type PdfVerification =
    | {
          status: 'valid';
          person: Person;
          time: Date;
          /** Si la anuló después de firmar. */
          revokedAt: Date | null;
          authority: string;
          tsa: string;
      }
    | {
          status: 'unsigned' | 'foreign' | 'changed' | 'inactive' | 'untrusted' | 'preparing' | 'unavailable';
      };

const find = <T extends { code: string }>(all: T[], code: string | undefined): T | undefined =>
    all.find((one) => one.code === code);

/** Lo comprueba este navegador: el PDF no sale de aquí, y a la red solo se le pregunta por el certificado de quien firma. */
export const verifyPdf = async (pdf: Uint8Array): Promise<PdfVerification> => {
    const signed = readPdfSignature(pdf);
    if (typeof signed === 'string') return { status: signed };
    const { certificate, signature, timestamp } = signed;
    const info = readPersonCertificate(certificate);
    const entry = signingEntry(certificate);
    if (!info || !entry) return { status: 'untrusted' };

    const [{ registrar, organisms, authorities }, document] = await Promise.all([
        readRegistry(),
        readRecord(entry.documentId),
    ]);
    const authority = find(authorities, info.issuer.code);
    const tsa = find(organisms, readCertificate(readTimestamp(timestamp, signature)!.certificate)?.subject.code);
    const tsaAuthority = tsa && find(authorities, hexToString(tsa.authority));
    if (!authority || !tsa || !tsaAuthority) return { status: 'untrusted' };

    if (!document) {
        // Recién creada por una entidad aceptada, o nadie responde de ella.
        const issuer = acceptedAuthorityKey(authority, registrar, BigInt(Math.floor(Date.now() / 1000)));
        const coming = issuer && isIssuedBy(certificate, issuer.certificate) && mayBeOnItsWay(info);
        return { status: coming ? 'preparing' : 'untrusted' };
    }
    const organism = find(organisms, document.organism);
    if (!organism) return { status: 'untrusted' };

    const verdict = checkSignature({ ...signed, document, organism, authority, tsa, tsaAuthority, registrar });
    if (typeof verdict === 'string') return { status: verdict };
    return {
        status: 'valid',
        ...verdict,
        revokedAt: document.revokedAt ? new Date(Number(document.revokedAt) * 1000) : null,
        authority: authority.name,
        tsa: tsa.name,
    };
};
