import type { Disclosure } from '@comun/core/disclosure';

export const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

/** Los datos de un certificado con la firma, como los lee web/lib/verify-certificate.ts. */
export const disclosedJson = ({ disclosures, signature }: { disclosures: Disclosure[]; signature: Uint8Array }) => ({
    disclosures: disclosures.map(({ salt, path, ...item }) => ({
        ...item,
        salt: base64(salt),
        path: path.map(base64),
    })),
    signature: base64(signature),
});
