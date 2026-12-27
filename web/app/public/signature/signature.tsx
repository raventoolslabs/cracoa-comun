'use client';

import type { Created } from '@comun/core/issuance';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Button, Modal, ModalFooter, Outcome, type OutcomeProps } from '@comun/ui/components';
import { longDay } from '../../../lib/format';
import {
    identify,
    openSignature,
    type OpenedSignature,
    requestOf,
    revokeSignature,
    useWallet,
} from '../../../lib/wallet';
import { IDENTIFICATION, Identify, IdentifyAgain, Person, returnFromClave, Steps } from '../identification';
import { WalletNeeded } from '../wallet-needed';

type State = 'start' | 'identified' | keyof typeof IDENTIFICATION | 'waiting' | 'revoked' | Created;

export function Signature() {
    const wallet = useWallet('ready');
    const [opened, setOpened] = useState<OpenedSignature | null>(null);
    const [state, setState] = useState<State>('start');
    const [revoking, setRevoking] = useState(false);
    // Lo que conteste una petición cancelada ya no cuenta.
    const current = useRef(0);

    useEffect(() => {
        const result = returnFromClave();
        if (!result) return;
        if (typeof result === 'string') return setState(result);
        setState('checking');
        openSignature(result.code).then(
            (found) => {
                setOpened(found);
                setState(found ? 'identified' : 'unidentified');
            },
            () => setState('failed'),
        );
    }, []);

    const start = () => {
        identify('signature').catch(() => setState('unavailable'));
    };
    const create = async () => {
        const attempt = ++current.current;
        setState('waiting');
        const answer = await window.comun!.createSignature(requestOf(opened!)).catch((): Created => 'failed');
        // La cartera pudo crearla después de cancelar aquí: eso se cuenta siempre.
        if (answer === 'created' || current.current === attempt) setState(answer);
    };
    const revoke = async () => {
        const next = await revokeSignature(opened!.revocation).then(
            (done): State => (done ? 'revoked' : 'unidentified'),
            (): State => 'failed',
        );
        setRevoking(false);
        if (next === 'revoked') setOpened({ ...opened!, signature: null });
        setState(next);
    };
    const goTo = (next: State) => () => {
        current.current++;
        setState(next);
    };

    if (state !== 'start' && state !== 'identified') {
        const actions: Record<typeof state, ReactNode> = {
            checking: null,
            unidentified: <IdentifyAgain onClick={start} />,
            unavailable: <Button onClick={start}>Volver a intentarlo</Button>,
            waiting: <Button onClick={goTo('identified')}>Cancelar</Button>,
            created: null,
            // Sin la cartera también se puede anular, y entonces no se puede crear otra.
            revoked: wallet === 'ready' && <Button onClick={create}>Crear otra firma</Button>,
            rejected: <Button onClick={goTo('identified')}>Volver a intentarlo</Button>,
            failed: <Button onClick={goTo('start')}>Volver a intentarlo</Button>,
        };
        return <Outcome key={state} {...OUTCOMES[state]} action={actions[state]} />;
    }

    const signature = state === 'identified' ? opened!.signature : null;
    // Quien ha perdido la cartera tiene que poder anular su firma: solo hace falta para crear una.
    if (state === 'identified' && !signature && wallet !== 'ready') return <WalletNeeded wallet={wallet} />;
    return (
        <>
            <h1 className="text-[30px] leading-[1.12] font-semibold text-balance sm:text-[38px]">Tu firma</h1>
            <p className="mt-3.5 max-w-[620px] text-base leading-relaxed text-ink-soft sm:text-[17px]">
                Con ella firmas documentos PDF desde tu cartera. La certifica la Entidad Certificadora Común (simulada)
                y dura un año.
            </p>

            <section className="mt-7 max-w-[620px] rounded-[14px] border border-line bg-surface p-[18px] sm:p-[22px]">
                {state === 'start' ? (
                    <Identify
                        onStart={start}
                        data="Los verá quien reciba lo que firmes, que es una prueba sin validez legal. Guardamos tu número mientras la firma esté activa, para que puedas anularla."
                    >
                        Para crear tu identidad en la cartera, empezar de nuevo si has olvidado la contraseña o anular
                        tu firma.
                    </Identify>
                ) : (
                    <Person resident={opened!.resident} details={signature && <Validity {...signature} />}>
                        {signature ? (
                            <>
                                {wallet === 'ready' && <Button onClick={create}>Empezar de nuevo</Button>}
                                <Button onClick={() => setRevoking(true)}>Anular mi firma</Button>
                            </>
                        ) : (
                            <Button variant="primary" onClick={create}>
                                Crear mi identidad
                            </Button>
                        )}
                        <Button onClick={goTo('start')}>No soy yo</Button>
                    </Person>
                )}
            </section>

            <div className="mt-9 max-w-[620px] border-t border-line-soft pt-5 sm:mt-11">
                {state === 'start' ? (
                    <>
                        <h2 className="text-base font-semibold">Qué va a pasar</h2>
                        <Steps steps={STEPS} />
                    </>
                ) : signature ? (
                    <div className="flex flex-col gap-[18px]">
                        <Aside title="¿Has cambiado de ordenador?">
                            Si exportaste tus certificados, impórtalos en la cartera y sigue con la misma firma.
                        </Aside>
                        <Aside title="¿No los exportaste o has olvidado la contraseña?">
                            Empieza de nuevo: eliges otra contraseña y se crea otra firma. La que tienes se anula, y lo
                            que firmaste sigue valiendo.
                        </Aside>
                    </div>
                ) : (
                    <Aside title="Qué verán los demás">
                        Quien reciba un documento firmado por ti verá tu nombre y tu DNI, como en cualquier firma
                        electrónica.
                    </Aside>
                )}
            </div>

            <Modal open={revoking} onClose={() => setRevoking(false)} title="¿Anular tu firma?">
                <Revoke onCancel={() => setRevoking(false)} onConfirm={revoke} />
            </Modal>
        </>
    );
}

const Validity = ({ since, expires_at }: NonNullable<OpenedSignature['signature']>) => (
    <dl className="mt-[18px] divide-y divide-line-soft border-y border-line-soft text-sm">
        {[
            ['Tu firma', `Activa desde el ${longDay(since)}`],
            // Caduca al empezar un día: el último que vale es el anterior.
            ['Vale hasta', longDay(new Date(expires_at * 1000 - 1))],
        ].map(([label, value]) => (
            <div key={label} className="flex flex-wrap gap-x-4 gap-y-0.5 py-[11px]">
                <dt className="w-[130px] text-ink-mute">{label}</dt>
                <dd>{value}</dd>
            </div>
        ))}
    </dl>
);

const Aside = ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-mute">{children}</p>
    </div>
);

function Revoke({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => Promise<void> }) {
    const [busy, setBusy] = useState(false);
    const confirm = () => {
        setBusy(true);
        void onConfirm();
    };

    return (
        <>
            <div className="px-6 pt-[22px]">
                <h2 className="text-lg font-semibold">¿Anular tu firma?</h2>
                <p className="mt-2.5 text-sm leading-relaxed text-ink-soft">
                    Lo que ya has firmado seguirá valiendo. No podrás firmar nada más con ella, y no se puede deshacer.
                </p>
            </div>
            <ModalFooter>
                <Button onClick={onCancel} disabled={busy} className="h-11">
                    Cancelar
                </Button>
                <Button variant="danger" onClick={confirm} disabled={busy} className="h-11">
                    {busy ? 'Un momento…' : 'Anular mi firma'}
                </Button>
            </ModalFooter>
        </>
    );
}

const STEPS = [
    'Te identificas en la página de Cl@ve y vuelves aquí.',
    'Eliges una contraseña en tu cartera. Te la pedirá al abrirla y cada vez que firmes.',
    'Exportas tus certificados, por si cambias de ordenador.',
];

const OUTCOMES: Record<Exclude<State, 'start' | 'identified'>, Omit<OutcomeProps, 'action'>> = {
    ...IDENTIFICATION,
    waiting: {
        tone: 'neutral',
        icon: 'wallet',
        title: 'Elige la contraseña en tu cartera',
        text: 'Se ha abierto en otra ventana.',
    },
    created: {
        tone: 'brand',
        icon: 'check',
        title: 'Tu identidad está lista',
        text: 'Abre la cartera cuando quieras firmar un PDF. Dentro de un minuto ya se podrá comprobar lo que firmes.',
    },
    revoked: {
        tone: 'neutral',
        icon: 'check',
        title: 'Has anulado tu firma',
        text: 'Lo que firmaste antes sigue valiendo.',
    },
    rejected: {
        tone: 'neutral',
        icon: 'cross',
        title: 'No se ha creado',
        text: 'No has elegido la contraseña. Si tenías otra firma, sigue activa.',
    },
    failed: {
        tone: 'danger',
        icon: 'offline',
        title: 'No se ha podido hacer',
        text: 'El servicio no responde. No ha cambiado nada: prueba dentro de un rato.',
    },
};
