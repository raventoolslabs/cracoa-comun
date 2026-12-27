import { Badge, ComunIcon, Heading, Icon } from '@comun/ui/components';
import type { ComponentProps, ReactNode } from 'react';

const Title = ({ children }: { children: string }) => (
    <span className="min-w-0 flex-1 text-[15px] font-semibold tracking-tight whitespace-nowrap">{children}</span>
);

/** Una página en su propia pestaña, con el ancho de lectura de la web. */
export const Tab = ({ children }: { children: ReactNode }) => (
    <div className="min-h-screen bg-canvas text-ink">
        <header className="border-b border-line-soft">
            <div className="mx-auto flex min-h-16 max-w-[784px] items-center gap-2 px-4 py-2 sm:gap-3 sm:px-8">
                <ComunIcon />
                <Title>Mi cartera</Title>
            </div>
        </header>
        <main className="mx-auto max-w-[784px] px-4 pt-8 pb-12 sm:px-8 sm:pt-14 sm:pb-[72px]">{children}</main>
    </div>
);

export interface ScreenProps {
    title: string;
    /** Con él, una flecha para volver en lugar del icono. */
    onBack?: () => void;
    footer?: ReactNode;
    children: ReactNode;
}

/** La cabecera, el contenido con su propio desplazamiento y, si hay, los botones al pie. */
export const Screen = ({ title, onBack, footer, children }: ScreenProps) => (
    <div className="flex h-screen min-h-[600px] flex-col bg-canvas text-ink">
        <header className="flex min-h-14 items-center gap-2 border-b border-line-soft px-4 py-1.5">
            {onBack ? (
                <button
                    type="button"
                    aria-label="Volver"
                    onClick={onBack}
                    className="-ml-3 flex size-11 items-center justify-center"
                >
                    <Icon name="left" size={20} />
                </button>
            ) : (
                <ComunIcon />
            )}
            <Title>{title}</Title>
        </header>
        <main className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-4 py-5">{children}</main>
        {footer && (
            <footer className="flex gap-2.5 border-t border-line-soft px-4 py-3.5 *:h-11 *:flex-auto *:px-2.5">
                {footer}
            </footer>
        )}
    </div>
);

/** El título de una pantalla, con su texto. */
export const Intro = ({
    badge,
    title,
    children,
}: {
    badge?: ComponentProps<typeof Badge>;
    title: string;
    children?: ReactNode;
}) => (
    <>
        {badge && (
            <div className="mb-4">
                <Badge {...badge} />
            </div>
        )}
        <Heading className="text-[21px] leading-tight">{title}</Heading>
        {children && <p className="mt-2 text-sm leading-relaxed text-ink-soft">{children}</p>}
    </>
);

export const Warning = ({ children }: { children: ReactNode }) => (
    <p className="mt-[18px] rounded-xl border border-warning/25 bg-warning/10 px-4 py-3 text-sm leading-relaxed text-warning">
        {children}
    </p>
);

/** Una acción secundaria, sin borde. */
export const TextButton = (props: ComponentProps<'button'>) => (
    <button
        type="button"
        className="flex min-h-11 w-full items-center justify-center text-sm font-medium text-brand-deep"
        {...props}
    />
);

export const idLabel = (idNumber: string): string => `${/^\d/.test(idNumber) ? 'DNI' : 'NIE'} ${idNumber}`;

/** Caduca al empezar un día: el último que vale es el anterior. */
export const lastDay = (notAfter: Date): string =>
    new Date(notAfter.getTime() - 1).toLocaleDateString('es', { dateStyle: 'long', timeZone: 'Europe/Madrid' });
