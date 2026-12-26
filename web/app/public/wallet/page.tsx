import type { Metadata } from 'next';
import { WalletInstall } from './install';

export const metadata: Metadata = { title: 'Instalar la cartera · Cracoa Común' };

export default function WalletPage() {
    return <WalletInstall />;
}
