import type { Credential } from '@comun/core/issuance';
import { ComunIcon, Icon, Pill } from '@comun/ui/components';
import { type ComponentProps, type ReactNode, useEffect, useState } from 'react';
import { type Status, statusOf } from '../status.js';

/** La cabecera, el contenido con su propio desplazamiento y, si hay, los botones al pie. */
export const Screen = ({
    title,
    onBack,
    footer,
    children,
}: {
    title: string;
    onBack?: () => void;
    footer?: ReactNode;
    children: ReactNode;
}) => (
    <div className="flex h-screen min-h-[600px] flex-col bg-canvas text-ink">
        <header className="flex min-h-14 items-center gap-2 border-b border-line-soft px-4 py-1.5">
            {onBack ? (
                <button
                    type="button"
                    onClick={onBack}
                    aria-label="Volver"
                    className="-ml-3.5 flex size-11 rotate-180 items-center justify-center"
                >
                    <Icon name="right" size={20} />
                </button>
            ) : (
                <ComunIcon />
            )}
            <span className="min-w-0 flex-1 text-[15px] font-semibold tracking-tight whitespace-nowrap">{title}</span>
            <Pill tone="warning">Prueba, sin validez legal</Pill>
        </header>
        <main className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-4 py-5">{children}</main>
        {footer && (
            <footer className="flex gap-2.5 border-t border-line-soft px-4 py-3.5 *:h-11 *:flex-1">{footer}</footer>
        )}
    </div>
);

const STATUS: Record<Status, { tone: ComponentProps<typeof Pill>['tone']; label: string }> = {
    preparing: { tone: 'neutral', label: 'En preparación' },
    valid: { tone: 'brand', label: 'Vigente' },
    invalid: { tone: 'danger', label: 'Ya no es válido' },
    unavailable: { tone: 'warning', label: 'Sin conexión' },
};
const RETRY_MS = 15_000;

/** Se pregunta cada vez que se abre, y se repite mientras pueda cambiar. */
export function StatusPill({ certificate }: { certificate: Credential }) {
    const [status, setStatus] = useState<Status | null>(null);

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout>;
        let closed = false;
        const check = async () => {
            const found = await statusOf(certificate);
            if (closed) return;
            setStatus(found);
            if (found === 'preparing' || found === 'unavailable') timer = setTimeout(check, RETRY_MS);
        };
        void check();
        return () => {
            closed = true;
            clearTimeout(timer);
        };
    }, [certificate]);

    if (!status) return <Pill>Comprobando…</Pill>;
    return <Pill tone={STATUS[status].tone}>{STATUS[status].label}</Pill>;
}

export const valueOf = ({ fields }: Credential, name: string): string =>
    fields.find(({ key }) => key === name)?.value ?? '';

const format = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeZone: 'Europe/Madrid' });

/** De un día YYYYMMDD. A mediodía: el mismo día en cualquier huso de España. */
export const dayOf = (day: string): string =>
    format.format(new Date(day.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3T12:00:00Z')));

/** El último día que vale: caduca al empezar el siguiente. */
export const lastDayOf = ({ expires_at }: Credential): string => format.format(new Date(expires_at * 1000 - 1));
