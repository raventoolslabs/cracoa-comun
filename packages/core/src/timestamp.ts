import { sha512 } from '@noble/hashes/sha2.js';
import { AsnConvert, OctetString } from '@peculiar/asn1-schema';
import { MessageImprint, TSTInfo } from '@peculiar/asn1-tsp';
import { buffer, createCms, der, readCms, sameBytes, sha512Algorithm } from './cms.js';
import { serialNumber } from './x509.js';

// Sellos de tiempo (RFC 3161): quien los pone firma la huella de una firma junto con la hora. No ve ni la firma ni el documento.

const TST_INFO = '1.2.840.113549.1.9.16.1.4';
// 2.999 es la rama de los ejemplos: este servicio no sigue ninguna política de verdad.
const POLICY = '2.999.1';

/** Lo único que se envía para sellar una firma. */
export const imprintOf = (signature: Uint8Array): Uint8Array => sha512(signature);

const contentOf = (imprint: Uint8Array, genTime: Date, serial: ArrayBuffer): Uint8Array =>
    der(
        new TSTInfo({
            version: 1,
            policy: POLICY,
            messageImprint: new MessageImprint({
                hashAlgorithm: sha512Algorithm(),
                hashedMessage: new OctetString(buffer(imprint)),
            }),
            serialNumber: serial,
            genTime,
        }),
    );

/** El certificado tiene que ser de sellado de tiempo. La hora va sin decimales. */
export const createTimestamp = (
    imprint: Uint8Array,
    now: Date,
    { certificate, secretKey }: { certificate: Uint8Array; secretKey: Uint8Array },
): Uint8Array => {
    const time = new Date(Math.floor(now.getTime() / 1000) * 1000);
    return createCms({ type: TST_INFO, content: contentOf(imprint, time, serialNumber()), certificate }, secretKey);
};

/** La hora y quién la puso, si el sello es de esa firma. Si es de fiar lo dice trustedTime (trust.ts). */
export const readTimestamp = (
    token: Uint8Array,
    signature: Uint8Array,
): { time: Date; certificate: Uint8Array } | null => {
    const cms = readCms(token);
    if (cms?.type !== TST_INFO || !cms.content || cms.timestamp) return null;
    try {
        const { genTime, serialNumber: serial } = AsnConvert.parse(cms.content, TSTInfo);
        // Como en cms.ts: solo se acepta lo que se escribiría aquí.
        return sameBytes(contentOf(imprintOf(signature), genTime, serial), cms.content) &&
            genTime.getTime() % 1000 === 0
            ? { time: genTime, certificate: cms.certificate }
            : null;
    } catch {
        return null;
    }
};
