import type { Metadata } from 'next';
import { Verifier } from './verifier';

export const metadata: Metadata = { title: 'Comprobar un anuncio · Cracoa Común' };

export default function VerifyPage() {
    return <Verifier />;
}
