import { ComunIcon, Pill } from '@comun/ui/components';
import type { ReactNode } from 'react';

/** La cabecera, el contenido con su propio desplazamiento y, si hay, los botones al pie. */
export const Screen = ({ title, footer, children }: { title: string; footer?: ReactNode; children: ReactNode }) => (
    <div className="flex h-screen min-h-[600px] flex-col bg-canvas text-ink">
        <header className="flex min-h-14 items-center gap-2 border-b border-line-soft px-4 py-1.5">
            <ComunIcon />
            <span className="min-w-0 flex-1 text-[15px] font-semibold tracking-tight whitespace-nowrap">{title}</span>
            <Pill tone="warning">Prueba, sin validez legal</Pill>
        </header>
        <main className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-4 py-5">{children}</main>
        {footer && (
            <footer className="flex gap-2.5 border-t border-line-soft px-4 py-3.5 *:h-11 *:flex-1">{footer}</footer>
        )}
    </div>
);
