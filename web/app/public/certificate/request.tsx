'use client';

import type { Receipt } from '@comun/core/issuance';
import Image from 'next/image';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Badge, Button, ButtonLink } from '@comun/ui/components';
import { identify, type Identified, identifiedBy, useWallet } from '../../../lib/wallet';
import clave from './clave.png';
import { Delivered, download } from './delivered';
import { Outcome, type OutcomeProps } from '../outcome';

/** `start`: hay que identificarse. `identified`: ya se sabe quién es. */
type State = 'start' | 'checking' | 'identified' | 'unidentified' | 'unknown' | 'unavailable' | 'waiting' | Receipt;

export function CertificateRequest() {
    // Se supone que está para no enseñar un aviso que desaparece.
    const wallet = useWallet('ready');
    const [identified, setIdentified] = useState<Identified | null>(null);
    const [state, setState] = useState<State>('start');
    // Lo que conteste una petición cancelada ya no cuenta.
    const current = useRef(0);

    // La vuelta de Cl@ve.
    useEffect(() => {
        const result = new URLSearchParams(window.location.hash.slice(1));
        const [code, error] = [result.get('code'), result.get('error')];
        if (!code && !error) return;
        // El código solo vale una vez: al recargar se empieza de nuevo.
        window.history.replaceState(null, '', window.location.pathname);
        if (!code) return setState(error === 'unknown' ? 'unknown' : 'unidentified');
        setState('checking');
        identifiedBy(code).then(
            (found) => {
                setIdentified(found);
                setState(found ? 'identified' : 'unidentified');
            },
            () => setState('failed'),
        );
    }, []);

    const start = () => {
        identify().catch(() => setState('unavailable'));
    };
    const request = async () => {
        const attempt = ++current.current;
        setState('waiting');
        const receipt = await Promise.resolve(window.comun!.receive(identified!.offer)).catch((): Receipt => 'failed');
        // Uno ya emitido se entrega siempre: la cartera pudo confirmarlo después de cancelar aquí, y no hay otra copia.
        if (typeof receipt === 'object') download(receipt);
        if (typeof receipt === 'object' || current.current === attempt) setState(receipt);
    };
    const goTo = (next: State) => () => {
        current.current++;
        setState(next);
    };

    if (wallet === 'missing') {
        return (
            <Outcome
                tone="warning"
                icon="wallet"
                title="Te falta la cartera"
                text="Es una extensión de tu navegador con la que confirmas lo que pides. Instálala y vuelve a esta página."
                action={
                    <>
                        <ButtonLink variant="primary" href="/comun/public/wallet">
                            Instalar la cartera
                        </ButtonLink>
                        <Button onClick={() => window.location.reload()}>Volver a comprobar</Button>
                    </>
                }
            />
        );
    }
    if (wallet === 'outdated') {
        return (
            <Outcome
                tone="warning"
                icon="wallet"
                title="Actualiza tu cartera"
                text="La que tienes es de una versión anterior y no puede entregarte el certificado. Descárgala otra vez y sustituye la carpeta."
                action={
                    <ButtonLink variant="primary" href="/comun/public/wallet">
                        Actualizar la cartera
                    </ButtonLink>
                }
            />
        );
    }
    if (typeof state === 'object') return <Delivered delivery={state} onAnother={goTo('start')} />;
    if (state !== 'start' && state !== 'identified') {
        const actions: Record<typeof state, ReactNode> = {
            checking: null,
            unidentified: <IdentifyAgain onClick={start} />,
            unknown: <IdentifyAgain onClick={start} />,
            unavailable: <Button onClick={start}>Volver a intentarlo</Button>,
            waiting: <Button onClick={goTo('identified')}>Cancelar</Button>,
            rejected: <Button onClick={goTo('identified')}>Volver a pedirlo</Button>,
            failed: <Button onClick={goTo('start')}>Volver a empezar</Button>,
        };
        return <Outcome key={state} {...OUTCOMES[state]} action={actions[state]} />;
    }

    return (
        <>
            <h1 className="text-[30px] leading-[1.12] font-semibold text-balance sm:text-[38px]">
                Pide tu certificado de empadronamiento
            </h1>
            <p className="mt-3.5 max-w-[620px] text-base leading-relaxed text-ink-soft sm:text-[17px]">
                Lo emite el Ayuntamiento de Madrid (simulado) y se descarga en PDF. Después decides tú con quién lo
                compartes.
            </p>

            <section className="mt-7 max-w-[620px] rounded-[14px] border border-line bg-surface p-[18px] sm:p-[22px]">
                {state === 'identified' ? (
                    <Person identified={identified!} onRequest={request} onAnother={goTo('start')} />
                ) : (
                    <Identify onStart={start} />
                )}
            </section>

            <div className="mt-9 max-w-[620px] border-t border-line-soft pt-5 sm:mt-11">
                <h2 className="text-base font-semibold">Qué va a pasar</h2>
                {state === 'identified' ? (
                    <p className="mt-1 text-sm leading-relaxed text-ink-mute">
                        Se abrirá tu cartera para que confirmes la petición. No se emite nada hasta que lo hagas.
                    </p>
                ) : (
                    <ol className="mt-3 flex flex-col gap-3">
                        {STEPS.map((step, i) => (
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
                )}
            </div>
        </>
    );
}

const Identify = ({ onStart }: { onStart: () => void }) => (
    <>
        <h2 className="text-lg font-semibold">Primero, identifícate</h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-ink-soft">
            Usamos el entorno de pruebas de Cl@ve. Tu navegador te pedirá que elijas un certificado.
        </p>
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

function Person({
    identified: { resident },
    onRequest,
    onAnother,
}: {
    identified: Identified;
    onRequest: () => void;
    onAnother: () => void;
}) {
    return (
        <>
            <div className="flex items-center gap-4">
                <Badge tone="brand" icon="check" />
                <div className="min-w-0">
                    <p className="text-[13px] text-ink-mute">Te has identificado con Cl@ve</p>
                    <h2 className="mt-0.5 text-lg font-semibold">{resident.name}</h2>
                    <p className="mt-0.5 text-sm text-ink-soft">
                        {/^\d/.test(resident.idNumber) ? 'DNI' : 'NIE'} {resident.idNumber}
                    </p>
                </div>
            </div>
            <div className="mt-5 flex flex-wrap gap-2.5 *:h-11 max-sm:*:w-full">
                <Button variant="primary" onClick={onRequest}>
                    Pedir certificado
                </Button>
                <Button onClick={onAnother}>No soy yo</Button>
            </div>
        </>
    );
}

const IdentifyAgain = ({ onClick }: { onClick: () => void }) => (
    <Button variant="primary" onClick={onClick}>
        Volver a identificarme
    </Button>
);

const STEPS = [
    'Te identificas en la página de Cl@ve y vuelves aquí.',
    'Confirmas la petición en tu cartera. No se emite nada hasta que lo hagas.',
    'El certificado se descarga en PDF.',
];

const OUTCOMES: Record<Exclude<State, 'start' | 'identified' | object>, Omit<OutcomeProps, 'action'>> = {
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
    waiting: {
        tone: 'neutral',
        icon: 'wallet',
        title: 'Confírmalo en tu cartera',
        text: 'Se ha abierto en otra ventana. El certificado se descargará cuando lo confirmes.',
    },
    rejected: {
        tone: 'neutral',
        icon: 'cross',
        title: 'No se ha pedido',
        text: 'No has confirmado la petición. Puedes hacerla otra vez cuando quieras.',
    },
    failed: {
        tone: 'danger',
        icon: 'cross',
        title: 'No se ha podido emitir',
        text: 'Han pasado más de cinco minutos, o el Ayuntamiento simulado no responde ahora. Vuelve a identificarte.',
    },
};
