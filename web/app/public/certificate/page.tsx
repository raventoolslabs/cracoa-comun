import type { Metadata } from 'next';
import { CertificateRequest } from './request';

export const metadata: Metadata = { title: 'Pedir un certificado · Cracoa Común' };

export default function CertificatePage() {
    return <CertificateRequest />;
}
