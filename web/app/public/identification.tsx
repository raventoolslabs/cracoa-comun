import Image from 'next/image';
import type { ReactNode } from 'react';
import { Badge, Button } from '@comun/ui/components';
import type { Identified } from '../../lib/wallet';
import clave from './clave.png';
import type { OutcomeProps } from './outcome';

/** Lo que trae la vuelta de Cl@ve: el código, o por qué no lo hay. null, si no se viene de allí. */
export const returnFromClave = (): { code: string } | 'unidentified' | 'unknown' | null => {
    const result = new URLSearchParams(window.location.hash.slice(1));
    const [code, error] = [result.get('code'), result.get('error')];
    if (!code && !error) return null;
    // El código solo vale una vez: al recargar se empieza de nuevo.
    window.history.replaceState(null, '', window.location.pathname);
    if (code) return { code };
    return error === 'unknown' ? 'unknown' : 'unidentified';
};

export const Identify = ({ children, onStart }: { children: string; onStart: () => void }) => (
    <>
        <h2 className="text-lg font-semibold">Primero, identifícate</h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-ink-soft">{children}</p>
        <p className="mt-4 rounded-xl border border-warning/25 bg-warning/10 px-4 py-3 text-sm leading-relaxed text-warning">
            <strong className="font-semibold">Entra solo con el certificado de pruebas.</strong> No uses el tuyo ni tu
            DNI: esto es un laboratorio y solo conoce a personas ficticias.
        </p>
        <div className="mt-[18px] flex *:h-12 max-sm:*:flex-1">
            <Button variant="clave" onClick={onStart}>
                Identificarme con
                <Image src={clave} alt="Cl@ve" width={87} height={28} unoptimized />
            </Button>
        </div>
    </>
);

/** Quién se ha identificado, con lo que puede hacer. */
export const Person = ({
    resident: { idNumber, name },
    details,
    children,
}: Pick<Identified, 'resident'> & { details?: ReactNode; children: ReactNode }) => (
    <>
        <div className="flex items-center gap-4">
            <Badge tone="brand" icon="check" />
            <div className="min-w-0">
                <p className="text-[13px] text-ink-mute">Te has identificado con Cl@ve</p>
                <h2 className="mt-0.5 text-lg font-semibold">{name}</h2>
                <p className="mt-0.5 text-sm text-ink-soft">
                    {/^\d/.test(idNumber) ? 'DNI' : 'NIE'} {idNumber}
                </p>
            </div>
        </div>
        {details}
        <div className="mt-5 flex flex-wrap gap-2.5 *:h-11 max-sm:*:w-full">{children}</div>
    </>
);

export const Steps = ({ steps }: { steps: string[] }) => (
    <ol className="mt-3 flex flex-col gap-3">
        {steps.map((step, i) => (
            <li key={step} className="flex gap-3 text-sm leading-relaxed text-ink-mute">
                <span
                    aria-hidden="true"
                    className="flex size-6 flex-none items-center justify-center rounded-full border border-line bg-surface-2 text-[12.5px] font-semibold text-ink"
                >
                    {i + 1}
                </span>
                <span className="min-w-0">{step}</span>
            </li>
        ))}
    </ol>
);

export const IdentifyAgain = ({ onClick }: { onClick: () => void }) => (
    <Button variant="primary" onClick={onClick}>
        Volver a identificarme
    </Button>
);

export const IDENTIFICATION: Record<
    'checking' | 'unidentified' | 'unknown' | 'unavailable',
    Omit<OutcomeProps, 'action'>
> = {
    checking: {
        tone: 'neutral',
        icon: 'clock',
        title: 'Comprobando quién eres',
        text: 'Tarda un momento.',
    },
    unidentified: {
        tone: 'warning',
        icon: 'cross',
        title: 'No hemos podido comprobar quién eres',
        text: 'Cl@ve no lo ha confirmado, o ha pasado demasiado tiempo. No se ha pedido nada.',
    },
    unknown: {
        tone: 'warning',
        icon: 'ban',
        title: 'No estás en el padrón de pruebas',
        text: 'Aquí solo hay personas ficticias. No hemos guardado tus datos. Vuelve a entrar con el certificado de pruebas.',
    },
    unavailable: {
        tone: 'danger',
        icon: 'offline',
        title: 'Ahora no te puedes identificar',
        text: 'El servicio no responde. Prueba dentro de un rato.',
    },
};
