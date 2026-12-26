import Link from 'next/link';
import { ComunIcon, Pill } from '@comun/ui/components';
import { Nav } from './nav';

export default function PublicLayout({ children }: Readonly<{ children: React.ReactNode }>) {
    return (
        <div className="group/page flex min-h-screen flex-col bg-canvas text-ink">
            <header className="border-b border-line-soft">
                <div className="mx-auto flex max-w-[1200px] items-center gap-2 px-4 py-3.5 sm:gap-3 sm:px-8 sm:py-2.5">
                    <Link
                        href="/public"
                        className="flex min-w-0 flex-1 items-center gap-2 text-[15px] font-semibold tracking-tight whitespace-nowrap sm:gap-3 sm:text-[17px]"
                    >
                        <ComunIcon />
                        Cracoa Común
                    </Link>
                    <Nav className="mr-5 hidden gap-7 text-sm sm:flex" />
                    <Pill tone="warning">Prueba, sin validez legal</Pill>
                </div>
                <Nav className="flex gap-[13px] border-t border-line-soft px-4 text-sm sm:hidden" />
            </header>

            {/* Ancho de lectura, salvo que la página pida más con data-wide. */}
            <main className="mx-auto w-full max-w-[784px] group-has-[[data-wide]]/page:max-w-[1056px] flex-1 px-4 pt-8 pb-12 sm:px-8 sm:pt-14 sm:pb-[72px]">
                {children}
            </main>

            <footer className="border-t border-line-soft bg-surface">
                <p className="mx-auto max-w-[784px] group-has-[[data-wide]]/page:max-w-[1056px] px-4 py-6 text-sm leading-relaxed text-ink-mute sm:px-8">
                    <strong className="font-semibold text-ink">Esto es un laboratorio.</strong> Las personas son
                    ficticias y los organismos, simulados. Nada de lo que se emite o se comprueba aquí sirve para un
                    trámite real.
                </p>
            </footer>
        </div>
    );
}
