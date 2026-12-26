'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const SECTIONS = [
    // En el móvil no caben enteras.
    { href: '/public/certificate', label: 'Pedir certificado', short: 'Pedir' },
    { href: '/public/verify', label: 'Comprobar' },
    { href: '/public/signature', label: 'Mi firma', short: 'Firma' },
    { href: '/public/bulletin', label: 'Boletín' },
    { href: '/public/organisms', label: 'Organismos' },
];

export const Nav = ({ className }: { className: string }) => {
    const pathname = usePathname();

    return (
        <nav aria-label="Secciones" className={className}>
            {SECTIONS.map(({ href, label, short }) => (
                <Link
                    key={href}
                    href={href}
                    aria-current={pathname === href ? 'page' : undefined}
                    className="inline-flex h-11 items-center text-ink-mute hover:text-ink aria-[current]:font-semibold aria-[current]:text-ink"
                >
                    <span className={short && 'hidden sm:inline'}>{label}</span>
                    {short && <span className="sm:hidden">{short}</span>}
                </Link>
            ))}
        </nav>
    );
};
