import type { Metadata } from 'next';
import { Signature } from './signature';

export const metadata: Metadata = { title: 'Mi firma · Cracoa Común' };

export default function SignaturePage() {
    return <Signature />;
}
