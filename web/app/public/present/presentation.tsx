'use client';

import { type FormEvent, type ReactNode, useRef, useState, useSyncExternalStore } from 'react';
import { parseCsv } from '@comun/core/csv';
import type { Presented } from '@comun/core/issuance';
import { Alert, Button, ButtonLink, Field, Outcome, type OutcomeProps } from '@comun/ui/components';
import { prepare, sendProof } from '../../../lib/presentation';
import { useWallet } from '../../../lib/wallet';
import { WalletNeeded } from '../wallet-needed';

type State = 'form' | 'checking' | 'waiting' | 'sent' | 'rejected' | 'foreign' | 'expired' | 'unavailable';

const onHashChange = (listener: () => void) => {
    window.addEventListener('hashchange', listener);
    return () => window.removeEventListener('hashchange', listener);
};

/** Quien abre el enlace: escribe el código de su certificado y lo confirma en la cartera. */
export function Presentation() {
    // Se supone que está para no enseñar un aviso que desaparece.
    const wallet = useWallet('ready');
    // null, en el servidor, que no ve lo que va detrás de #.
    const nonce = useSyncExternalStore(
        onHashChange,
        () => window.location.hash.slice(1),
        () => null,
    );

    if (nonce !== null && !/^[0-9a-f]{64}$/.test(nonce)) return <Outcome {...OUTCOMES.expired} action={null} />;
    if (wallet !== 'ready') return <WalletNeeded wallet={wallet} />;
    // Otro enlace en la misma pestaña empieza de cero.
    return <Reply key={nonce} nonce={nonce ?? ''} />;
}

function Reply({ nonce }: { nonce: string }) {
    const [state, setState] = useState<State>('form');
    const [code, setCode] = useState('');
    // Lo que conteste la cartera después de cancelar no se envía.
    const current = useRef(0);

    const present = async (csv: string) => {
        const attempt = ++current.current;
        const cancelled = () => current.current !== attempt;
        setState('checking');
        try {
            const request = await prepare(nonce, csv);
            if (cancelled()) return;
            if (typeof request === 'string') return setState(request);
            setState('waiting');
            const answer: Presented = await window.comun!.present(request);
            if (cancelled()) return;
            if (answer === 'rejected') return setState('rejected');
            if (answer === 'failed') return setState('unavailable');
            if (answer === 'noIdentity') return setState('foreign');
            setState('checking');
            setState(await sendProof(nonce, answer.proof));
        } catch {
            if (!cancelled()) setState('unavailable');
        }
    };
    const back = () => {
        current.current++;
        setState('form');
    };

    if (state !== 'form') {
        const actions: Record<typeof state, ReactNode> = {
            checking: null,
            waiting: <Button onClick={back}>Cancelar</Button>,
            sent: null,
            rejected: <Button onClick={back}>Volver</Button>,
            foreign: (
                <>
                    <Button variant="primary" onClick={back}>
                        Volver a escribirlo
                    </Button>
                    <RequestLink />
                </>
            ),
            expired: null,
            unavailable: <Button onClick={back}>Volver a intentarlo</Button>,
        };
        return <Outcome key={state} {...OUTCOMES[state]} action={actions[state]} />;
    }

    return (
        <CodeForm
            initial={code}
            onSubmit={(written, csv) => {
                setCode(written);
                void present(csv);
            }}
        />
    );
}

/** En otra pestaña, para no perder el enlace. */
const RequestLink = () => (
    <ButtonLink href="/comun/public/certificate" target="_blank">
        Pedir un certificado
    </ButtonLink>
);

function CodeForm({ initial, onSubmit }: { initial: string; onSubmit: (written: string, csv: string) => void }) {
    const [error, setError] = useState(false);

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const written = String(new FormData(event.currentTarget).get('csv'));
        const csv = parseCsv(written);
        setError(!csv);
        if (csv) onSubmit(written, csv);
    };

    return (
        <>
            <h1 className="text-[30px] leading-[1.12] font-semibold text-balance sm:text-[38px]">
                Te piden que demuestres que estás en el padrón de Madrid
            </h1>
            <p className="mt-3.5 max-w-[620px] text-base leading-relaxed text-ink-soft sm:text-[17px]">
                Quien te ha enviado el enlace solo verá eso. No verá tu nombre, tu DNI o NIE ni tu domicilio.
            </p>

            <form onSubmit={submit} className="mt-8 flex max-w-[620px] flex-col gap-4">
                <Field
                    code
                    label="Código de tu certificado"
                    name="csv"
                    defaultValue={initial}
                    placeholder="7K4Q-M2XH-9TRB-…"
                    maxLength={60}
                    aria-invalid={error}
                    hint="Está al pie del PDF que descargaste. Tampoco lo verá."
                />
                {error && <Alert>Ese código no está completo o tiene algún carácter que no se usa. Revísalo.</Alert>}
                <div>
                    <Button type="submit" variant="primary" className="w-full sm:w-auto">
                        Continuar
                    </Button>
                </div>
            </form>
            <p className="mt-6 max-w-[620px] rounded-xl border border-warning/25 bg-warning/10 px-4 py-3 text-sm leading-relaxed text-warning">
                <strong className="font-semibold">¿Esperabas esta petición?</strong> Si no sabes quién te ha enviado el
                enlace, cierra esta página.
            </p>

            <div className="mt-9 max-w-[620px] border-t border-line-soft pt-5 sm:mt-11">
                <h2 className="font-semibold tracking-tight">¿No tienes el certificado?</h2>
                <p className="mt-1 mb-3.5 text-sm leading-relaxed text-ink-mute">
                    Pídelo antes con esta misma cartera. El enlace vale 10 minutos: si no te da tiempo, pide que te
                    envíen otro.
                </p>
                <RequestLink />
            </div>
        </>
    );
}

const OUTCOMES: Record<Exclude<State, 'form'>, Omit<OutcomeProps, 'action'>> = {
    checking: {
        tone: 'neutral',
        icon: 'clock',
        title: 'Un momento…',
        text: 'Estamos comprobando el enlace y el certificado.',
    },
    waiting: {
        tone: 'neutral',
        icon: 'wallet',
        title: 'Confírmalo en tu cartera',
        text: 'Se ha abierto en otra ventana.',
    },
    sent: {
        tone: 'brand',
        icon: 'check',
        title: 'Ya lo has demostrado',
        text: 'Quien te lo pidió ya puede verlo. Puedes cerrar esta página.',
    },
    rejected: {
        tone: 'neutral',
        icon: 'cross',
        title: 'No se ha enviado nada',
        text: 'No lo has confirmado. Quien te lo pidió no recibe ningún aviso.',
    },
    foreign: {
        tone: 'warning',
        icon: 'cross',
        title: 'Ese certificado no es de esta cartera',
        text: 'Revisa el código. Si lo pediste con otra cartera o con otra identidad, ábrela y vuelve a intentarlo. Si ya no la tienes, pide uno nuevo.',
    },
    expired: {
        tone: 'warning',
        icon: 'clock',
        title: 'Este enlace ya no vale',
        text: 'Pide a quien te lo envió que cree otro.',
    },
    unavailable: {
        tone: 'danger',
        icon: 'offline',
        title: 'No se ha podido enviar',
        text: 'El servicio no responde. Prueba dentro de un rato.',
    },
};
