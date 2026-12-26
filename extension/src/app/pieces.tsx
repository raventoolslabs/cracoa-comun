import { ComunIcon, Pill } from '@comun/ui/components';
import type { ReactNode } from 'react';

const Header = ({ title }: { title: string }) => (
    <>
        <ComunIcon />
        <span className="min-w-0 flex-1 text-[15px] font-semibold tracking-tight whitespace-nowrap">{title}</span>
        <Pill tone="warning">Prueba, sin validez legal</Pill>
    </>
);

/** Una página en su propia pestaña, con el ancho de lectura de la web. */
export const Tab = ({ children }: { children: ReactNode }) => (
    <div className="min-h-screen bg-canvas text-ink">
        <header className="border-b border-line-soft">
            <div className="mx-auto flex min-h-16 max-w-[784px] items-center gap-2 px-4 py-2 sm:gap-3 sm:px-8">
                <Header title="Mi cartera" />
            </div>
        </header>
        <main className="mx-auto max-w-[784px] px-4 pt-8 pb-12 sm:px-8 sm:pt-14 sm:pb-[72px]">{children}</main>
    </div>
);

/** La cabecera, el contenido con su propio desplazamiento y, si hay, los botones al pie. */
export const Screen = ({ title, footer, children }: { title: string; footer?: ReactNode; children: ReactNode }) => (
    <div className="flex h-screen min-h-[600px] flex-col bg-canvas text-ink">
        <header className="flex min-h-14 items-center gap-2 border-b border-line-soft px-4 py-1.5">
            <Header title={title} />
        </header>
        <main className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-4 py-5">{children}</main>
        {footer && (
            <footer className="flex gap-2.5 border-t border-line-soft px-4 py-3.5 *:h-11 *:flex-1">{footer}</footer>
        )}
    </div>
);
