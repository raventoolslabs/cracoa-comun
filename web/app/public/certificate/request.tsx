'use client';

import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Button, ButtonLink } from '@comun/ui/components';
import { listResidents, type Receipt, requestCertificate, type Resident, useWallet } from '../../../lib/wallet';
import { Outcome, type OutcomeProps } from '../outcome';

type State = 'form' | 'waiting' | Receipt;

export function CertificateRequest() {
    // Se supone que está para no enseñar un aviso que desaparece.
    const wallet = useWallet(true);
    const [residents, setResidents] = useState<Resident[] | null>(null);
    const [state, setState] = useState<State>('form');
    // Lo que conteste una petición cancelada ya no cuenta.
    const current = useRef(0);

    useEffect(() => {
        listResidents().then(setResidents, () => setState('failed'));
    }, []);

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const idNumber = String(new FormData(event.currentTarget).get('resident'));
        const attempt = ++current.current;
        setState('waiting');
        const receipt = await requestCertificate(idNumber).catch((): Receipt => 'failed');
        if (current.current === attempt) setState(receipt);
    };
    const reset = () => {
        current.current++;
        // Sin las personas no hay formulario al que volver.
        if (!residents) return window.location.reload();
        setState('form');
    };

    if (!wallet) {
        return (
            <Outcome
                tone="warning"
                icon="wallet"
                title="Te falta la cartera"
                text="El certificado se guarda en una extensión de tu navegador. Instálala y vuelve a esta página."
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
    if (state !== 'form') {
        const { action, ...outcome } = OUTCOMES[state];
        return <Outcome key={state} {...outcome} action={<Button onClick={reset}>{action}</Button>} />;
    }

    return (
        <>
            <h1 className="text-[30px] leading-[1.12] font-semibold text-balance sm:text-[38px]">
                Pide tu certificado de empadronamiento
            </h1>
            <p className="mt-3.5 max-w-[620px] text-base leading-relaxed text-ink-soft sm:text-[17px]">
                Lo emite el Ayuntamiento de Madrid (simulado) y llega a tu cartera. Después decides tú con quién lo
                compartes.
            </p>

            <form onSubmit={submit} className="mt-8 flex max-w-[620px] flex-col gap-5">
                <fieldset className="min-w-0" aria-describedby="who">
                    <legend className="text-sm font-medium">¿Quién eres?</legend>
                    <p id="who" className="mt-1 mb-3 text-[13px] leading-normal text-ink-mute">
                        Elige una de estas personas ficticias. Aquí no se comprueba la identidad de nadie.
                    </p>
                    {/* El hueco de las tres, para que el botón no salte al llegar. */}
                    <div className="flex min-h-[212px] flex-col gap-2.5">
                        {residents?.map(({ idNumber, name }, i) => (
                            <label
                                key={idNumber}
                                className="flex min-h-[60px] cursor-pointer items-center gap-3 rounded-xl border border-line bg-canvas px-4 py-2.5 has-checked:border-brand has-checked:bg-brand/10 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"
                            >
                                <input
                                    type="radio"
                                    name="resident"
                                    value={idNumber}
                                    defaultChecked={i === 0}
                                    className="size-[18px] flex-none accent-brand outline-none"
                                />
                                <span className="min-w-0">
                                    <span className="block text-[15px] font-semibold">{name}</span>
                                    <span className="block text-[13px] text-ink-mute">
                                        {/^\d/.test(idNumber) ? 'DNI' : 'NIE'} {idNumber}
                                    </span>
                                </span>
                            </label>
                        ))}
                    </div>
                </fieldset>
                <Button type="submit" variant="primary" disabled={!residents} className="h-11 sm:self-start sm:px-6">
                    Pedir certificado
                </Button>
            </form>

            <div className="mt-9 max-w-[620px] border-t border-line-soft pt-5 sm:mt-12">
                <h2 className="text-base font-semibold">Qué va a pasar</h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-mute">
                    Se abrirá tu cartera con los datos del certificado. No se guarda nada hasta que lo aceptes.
                </p>
            </div>
        </>
    );
}

const OUTCOMES: Record<Exclude<State, 'form'>, Omit<OutcomeProps, 'action'> & { action: string }> = {
    waiting: {
        tone: 'neutral',
        icon: 'clock',
        title: 'Sigue en tu cartera',
        text: 'Se ha abierto en otra ventana. Revisa los datos y acepta el certificado.',
        action: 'Cancelar',
    },
    saved: {
        tone: 'brand',
        icon: 'check',
        title: 'Ya está en tu cartera',
        text: 'Ábrela para verlo o compartirlo. En unos minutos aparecerá como vigente.',
        action: 'Pedir otro',
    },
    rejected: {
        tone: 'neutral',
        icon: 'cross',
        title: 'No se ha guardado',
        text: 'Has rechazado el certificado. Puedes pedirlo otra vez cuando quieras.',
        action: 'Volver a pedirlo',
    },
    failed: {
        tone: 'danger',
        icon: 'cross',
        title: 'No se ha podido emitir',
        text: 'El Ayuntamiento simulado no responde ahora. Prueba dentro de un rato.',
        action: 'Volver a intentarlo',
    },
};
