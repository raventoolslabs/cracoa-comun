import { issuerUrlOf } from '@comun/core/issuance';

export const PUBLIC_URL: string = import.meta.env.COMUN_PUBLIC_URL;
export const ISSUER_URL = issuerUrlOf(PUBLIC_URL);
export const SIGNATURE_URL = new URL('/comun/public/signature', PUBLIC_URL).href;
export const REQUEST_URL = new URL('/comun/public/certificate', PUBLIC_URL).href;
