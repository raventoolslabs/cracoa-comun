'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { CracoaAssistant, useCracoaUser } from '@raventoolslabs/cracoa-app-kit/react';
import { Alert, ComunIcon, Pill } from '@comun/ui/components';
import { ApiError, readRegistry, type Registry } from '../../lib/admin';
import { RegistryContext } from './registry-context';

const APP = 'comun';

const SECTIONS = [
    { href: '/', label: 'Organismos', paths: /^\/$|^\/organisms/ },
    { href: '/authorities', label: 'Entidades certificadoras', short: 'Entidades', paths: /^\/authorities/ },
    { href: '/certificates', label: 'Certificados', paths: /^\/certificates/ },
    { href: '/announcements', label: 'Anuncios', paths: /^\/announcements/ },
];

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
    const me = useCracoaUser(APP);
    const pathname = usePathname();
    const [registry, setRegistry] = useState<Registry | null>(null);
    const [error, setError] = useState<string | null>(null);

    const reload = useCallback(async () => {
        try {
            setRegistry(await readRegistry());
            setError(null);
        } catch (failure) {
            const { status, message } = failure as ApiError;
            const forbidden = status === 401 || status === 403;
            // Sin permiso, tampoco se queda en pantalla lo que ya se había leído.
            if (forbidden) setRegistry(null);
            setError(
                forbidden
                    ? 'Solo pueden entrar los administradores de la organización que lleva el registro.'
                    : message,
            );
        }
    }, []);

    useEffect(() => {
        if (!me) return;
        void reload();
        // Al volver a la pestaña puede haber una firma pendiente de otra persona.
        window.addEventListener('focus', reload);
        return () => window.removeEventListener('focus', reload);
    }, [me, reload]);

    const pending = registry?.proposals.length ?? 0;

    return (
        <div className="min-h-screen bg-canvas text-ink">
            <header className="border-b border-line-soft">
                <div className="mx-auto flex max-w-[1200px] items-center gap-2 px-4 py-3.5 sm:gap-3 sm:px-8 sm:py-[18px]">
                    <ComunIcon />
                    <div className="min-w-0 flex-1">
                        <div className="text-[15px] font-semibold tracking-tight whitespace-nowrap sm:text-[17px]">
                            Cracoa Común
                        </div>
                        <div className="hidden truncate text-[12.5px] text-ink-mute sm:block">
                            {me ? `${me.user.name ?? me.user.email} · ${me.user.organization?.name}` : '…'}
                        </div>
                    </div>
                    <Pill tone="warning">Prueba, sin validez legal</Pill>
                </div>
                <nav
                    aria-label="Administración"
                    className="mx-auto flex max-w-[1200px] gap-5 overflow-x-auto px-4 text-sm sm:gap-7 sm:px-8"
                >
                    {SECTIONS.map(({ href, label, short, paths }) => (
                        <Link
                            key={href}
                            href={href}
                            aria-current={paths.test(pathname) ? 'page' : undefined}
                            className="inline-flex h-11 items-center gap-2 border-b-2 border-transparent whitespace-nowrap text-ink-mute hover:text-ink aria-[current]:border-brand aria-[current]:font-semibold aria-[current]:text-ink"
                        >
                            {short ? (
                                <>
                                    <span className="sm:hidden">{short}</span>
                                    <span className="hidden sm:inline">{label}</span>
                                </>
                            ) : (
                                label
                            )}
                            {short && pending > 0 && (
                                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-warning/10 px-1 text-[12.5px] font-semibold text-warning">
                                    {pending}
                                    <span className="sr-only"> por firmar</span>
                                </span>
                            )}
                        </Link>
                    ))}
                </nav>
            </header>

            <main className="mx-auto max-w-[1200px] px-4 pt-6 pb-24 sm:px-8 sm:pt-9">
                {me === null && <Alert>No tienes acceso a Cracoa Común.</Alert>}
                {me !== null && error && <Alert>{error}</Alert>}
                {me !== null && !error && !registry && (
                    <p role="status" className="text-sm text-ink-mute">
                        Consultando el registro…
                    </p>
                )}
                {me && registry && (
                    <div className={error ? 'mt-6' : undefined}>
                        <RegistryContext value={{ registry, reload }}>{children}</RegistryContext>
                    </div>
                )}
            </main>

            {me && (
                <CracoaAssistant
                    app={APP}
                    title="Asistente de Cracoa Común"
                    screen={{
                        page: pathname,
                        pendingSignatures: registry?.proposals.slice(0, 5).map(({ type, name }) => ({ type, name })),
                    }}
                />
            )}
        </div>
    );
}
