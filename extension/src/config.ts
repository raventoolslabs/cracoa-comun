import { issuerUrlOf } from '@comun/core/issuance';

export const PUBLIC_URL: string = import.meta.env.COMUN_PUBLIC_URL;
export const PUBLIC_API = new URL('/comun/api/public', PUBLIC_URL).href;
export const ISSUER_URL = issuerUrlOf(PUBLIC_URL);
export const SIGNATURE_URL = new URL('/comun/public/signature', PUBLIC_URL).href;
export const INSTALL_URL = new URL('/comun/public/wallet', PUBLIC_URL).href;
export const REQUEST_URL = new URL('/comun/public/certificate', PUBLIC_URL).href;
