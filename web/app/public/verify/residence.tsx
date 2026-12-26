import { type ComponentProps, useState } from 'react';
import { Badge, Button } from '@comun/ui/components';
import type { CertificateVerification } from '../../../lib/verify-certificate';
import { type Residence as Answer, verifyResidence } from '../../../lib/verify-residence';

/** Si lleva más de 3 años en el padrón, sin ver desde cuándo. Solo se pregunta si se pide: tarda unos segundos. */
export function Residence({ certificate }: { certificate: Extract<CertificateVerification, { status: 'confirmed' }> }) {
    const [state, setState] = useState<'ask' | 'waiting' | Answer>('ask');
    const { badge, title, text, action } = VIEWS[state];

    const check = async () => {
        setState('waiting');
        setState(await verifyResidence(certificate.documentId, certificate.access, certificate.root));
    };

    return (
        <section
            aria-live="polite"
            className="mt-4 flex flex-col gap-3.5 rounded-[14px] border border-line bg-surface p-4 sm:flex-row sm:items-center sm:px-5 sm:py-[18px]"
        >
            <div className="flex min-w-0 flex-1 gap-3.5">
                {badge && <Badge {...badge} />}
                <div className="min-w-0">
                    <h2 className="text-[17px] leading-snug font-semibold tracking-tight">{title}</h2>
                    <p className="mt-0.5 text-sm leading-relaxed text-ink-mute">{text}</p>
                </div>
            </div>
            {action && (
                <Button onClick={check} className="h-11">
                    {action}
                </Button>
            )}
        </section>
    );
}

const VIEWS: Record<
    'ask' | 'waiting' | Answer,
    { badge?: ComponentProps<typeof Badge>; title: string; text: string; action?: string }
> = {
    ask: {
        title: '¿Lleva más de 3 años en el padrón?',
        text: 'Se puede comprobar sin ver desde cuándo.',
        action: 'Comprobarlo',
    },
    waiting: {
        badge: { tone: 'neutral', icon: 'clock' },
        title: 'Preparando la respuesta…',
        text: 'Suele tardar menos de 15 segundos. No cierres esta página.',
    },
    proven: {
        badge: { tone: 'brand', icon: 'check' },
        title: 'Sí, lleva más de 3 años',
        text: 'Está confirmado por el Ayuntamiento. La fecha no se muestra.',
    },
    unproven: {
        badge: { tone: 'neutral', icon: 'cross' },
        title: 'No consta que lleve más de 3 años',
        text: 'El Ayuntamiento no lo puede confirmar. Que está en el padrón de Madrid sigue siendo cierto.',
    },
    unavailable: {
        badge: { tone: 'warning', icon: 'offline' },
        title: 'No se puede comprobar ahora',
        text: 'El Ayuntamiento no responde. Eso no significa que no lleve 3 años.',
        action: 'Volver a comprobar',
    },
};
