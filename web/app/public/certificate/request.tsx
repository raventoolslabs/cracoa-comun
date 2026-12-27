'use client';

import type { Receipt } from '@comun/core/issuance';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Button, ButtonLink, Outcome, type OutcomeProps } from '@comun/ui/components';
import { identify, type Identified, identifiedBy, requestOf, useWallet } from '../../../lib/wallet';
import { Delivered, download } from './delivered';
import { IDENTIFICATION, Identify, IdentifyAgain, Person, returnFromClave, Steps } from '../identification';
import { WalletNeeded } from '../wallet-needed';

/** `start`: hay que identificarse. `identified`: ya se sabe quién es. */
type State = 'start' | 'identified' | keyof typeof IDENTIFICATION | 'waiting' | Receipt;

export function CertificateRequest() {
    // Se supone que está para no enseñar un aviso que desaparece.
    const wallet = useWallet('ready');
    const [identified, setIdentified] = useState<Identified | null>(null);
    const [state, setState] = useState<State>('start');
    // Lo que conteste una petición cancelada ya no cuenta.
    const current = useRef(0);

    useEffect(() => {
        const result = returnFromClave();
        if (!result) return;
        if (typeof result === 'string') return setState(result);
        setState('checking');
        identifiedBy(result.code).then(
            (found) => {
                setIdentified(found);
                setState(found ? 'identified' : 'unidentified');
            },
            () => setState('failed'),
        );
    }, []);

    const start = () => {
        identify('certificate').catch(() => setState('unavailable'));
    };
    const request = async () => {
        const attempt = ++current.current;
        setState('waiting');
        const receipt = await window.comun!.receive(requestOf(identified!)).catch((): Receipt => 'failed');
        // Uno ya emitido se entrega siempre: la cartera pudo confirmarlo después de cancelar aquí, y no hay otra copia.
        if (typeof receipt === 'object') download(receipt);
        if (typeof receipt === 'object' || current.current === attempt) setState(receipt);
    };
    const goTo = (next: State) => () => {
        current.current++;
        setState(next);
    };

    if (wallet !== 'ready') return <WalletNeeded wallet={wallet} />;
    if (typeof state === 'object') return <Delivered delivery={state} onAnother={goTo('start')} />;
    if (state !== 'start' && state !== 'identified') {
        const actions: Record<typeof state, ReactNode> = {
            checking: null,
            unidentified: <IdentifyAgain onClick={start} />,
            unavailable: <Button onClick={start}>Volver a intentarlo</Button>,
            waiting: <Button onClick={goTo('identified')}>Cancelar</Button>,
            rejected: <Button onClick={goTo('identified')}>Volver a pedirlo</Button>,
            noIdentity: (
                <ButtonLink variant="primary" href="/comun/public/signature">
                    Crear mi identidad
                </ButtonLink>
            ),
            otherIdentity: <Button onClick={goTo('identified')}>Volver a intentarlo</Button>,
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
                    <Person resident={identified!.resident}>
                        <Button variant="primary" onClick={request}>
                            Pedir certificado
                        </Button>
                        <Button onClick={goTo('start')}>No soy yo</Button>
                    </Person>
                ) : (
                    <Identify
                        onStart={start}
                        data="Salen en el certificado, que es una prueba sin validez legal. Los demás datos son inventados. Aquí no guardamos ni tu nombre ni tu número."
                    >
                        Usamos el entorno de pruebas de Cl@ve. Tu navegador te pedirá que elijas un certificado.
                    </Identify>
                )}
            </section>

            <div className="mt-9 max-w-[620px] border-t border-line-soft pt-5 sm:mt-11">
                <h2 className="text-base font-semibold">Qué va a pasar</h2>
                {state === 'identified' ? (
                    <p className="mt-1 text-sm leading-relaxed text-ink-mute">
                        Se abrirá tu cartera para que confirmes la petición. No se emite nada hasta que lo hagas.
                    </p>
                ) : (
                    <Steps steps={STEPS} />
                )}
            </div>
        </>
    );
}

const STEPS = [
    'Te identificas en la página de Cl@ve y vuelves aquí.',
    'Confirmas la petición en tu cartera. No se emite nada hasta que lo hagas.',
    'El certificado se descarga en PDF.',
];

const OUTCOMES: Record<Exclude<State, 'start' | 'identified' | object>, Omit<OutcomeProps, 'action'>> = {
    ...IDENTIFICATION,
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
    noIdentity: {
        tone: 'neutral',
        icon: 'wallet',
        title: 'Primero crea tu identidad',
        text: 'Esta cartera todavía no tiene la tuya. Se crea una vez, con Cl@ve. Después vuelve a pedir el certificado.',
    },
    otherIdentity: {
        tone: 'warning',
        icon: 'cross',
        title: 'No se ha pedido',
        text: 'La cartera estaba abierta con la identidad de otra persona. Ábrela con la tuya y vuelve a intentarlo.',
    },
    failed: {
        tone: 'danger',
        icon: 'cross',
        title: 'No se ha podido emitir',
        text: 'Han pasado más de cinco minutos, o el Ayuntamiento simulado no responde ahora. Vuelve a identificarte.',
    },
};
