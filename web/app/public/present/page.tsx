import type { Metadata } from 'next';
import { Presentation } from './presentation';

export const metadata: Metadata = { title: 'Demostrar un certificado · Cracoa Común' };

export default function PresentPage() {
    return <Presentation />;
}
