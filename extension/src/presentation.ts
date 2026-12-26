import { certificateKeys, createPresentation, type PresentationRequest } from '@comun/core/issuance';

/** Lo que pide la página; null si no está bien formado. */
export const readRequest = (value: unknown): PresentationRequest | null => {
    const { document, holderNonce, nonce } = (value ?? {}) as Partial<Record<keyof PresentationRequest, unknown>>;
    if (typeof document !== 'string' || !/^[0-9A-Z]{30}$/.test(document)) return null;
    if (typeof holderNonce !== 'string' || typeof nonce !== 'string') return null;
    return holderNonce.length <= 100 && nonce.length <= 100 ? { document, holderNonce, nonce } : null;
};

/** Firma el reto con la clave de ese certificado. Si lo pidió otra cartera sale otra clave, y nadie la acepta. */
export const prove = (
    issuer: string,
    { document, holderNonce, nonce }: PresentationRequest,
    seed: Uint8Array,
): string => createPresentation(certificateKeys(seed, holderNonce), { issuer, nonce, document });
