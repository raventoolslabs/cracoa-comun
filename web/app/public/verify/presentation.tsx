import { type ReactNode, useEffect, useState } from 'react';
import { Badge, Button, Heading } from '@comun/ui/components';
import { longDay, shortName, time, withArticle } from '../../../lib/format';
import {
    type Answer,
    createLink,
    type Link,
    type PresentationVerification,
    verifyAnswer,
    waitForAnswer,
} from '../../../lib/presentation';
import type { Confirmed } from '../../../lib/verify-certificate';
import { Outcome, type OutcomeProps } from '../outcome';
import { Check, Facts } from './checks';

type Result = PresentationVerification | { status: 'expired' } | { status: 'unavailable' };

/** Pedir a alguien que demuestre que está en el padrón, sin ver su DNI: un enlace y su respuesta. */
export function LinkCheck({ onClose }: { onClose: () => void }) {
    const [attempt, setAttempt] = useState(0);
    return <Attempt key={attempt} onAgain={() => setAttempt(attempt + 1)} onClose={onClose} />;
}

function Attempt({ onAgain, onClose }: { onAgain: () => void; onClose: () => void }) {
    const [link, setLink] = useState<Link | null>(null);
    const [received, setReceived] = useState<{ answer: Answer; at: Date } | null>(null);
    const [result, setResult] = useState<Result | null>(null);

    useEffect(() => {
        const abort = new AbortController();
        const run = async () => {
            const created = await createLink();
            if (abort.signal.aborted) return;
            setLink(created);
            const answer = await waitForAnswer(created, abort.signal);
            if (abort.signal.aborted) return;
            if (!answer) return setResult({ status: 'expired' });
            setReceived({ answer, at: new Date() });
            setResult(await verifyAnswer(created, answer));
        };
        run().catch(() => setResult({ status: 'unavailable' }));
        return () => abort.abort();
    }, []);

    if (!result) {
        if (link && !received) return <Waiting link={link} onCancel={onClose} />;
        return (
            <p role="status" className="text-base text-ink-soft">
                {received ? 'Comprobando la respuesta…' : 'Creando el enlace…'}
            </p>
        );
    }
    if (result.status === 'confirmed') return <Proven result={result} at={received!.at} onAnother={onClose} />;

    const check = async () => {
        setResult(null);
        setResult(await verifyAnswer(link!, received!.answer).catch((): Result => ({ status: 'unavailable' })));
    };
    // Con la respuesta ya recibida no hace falta otro enlace.
    const again = <Button onClick={received ? check : onAgain}>Volver a comprobar</Button>;
    const another = <Button onClick={onAgain}>Crear otro enlace</Button>;
    const actions: Record<typeof result.status, ReactNode> = {
        expired: (
            <Button variant="primary" onClick={onAgain}>
                Crear otro enlace
            </Button>
        ),
        revoked: another,
        mismatch: another,
        preparing: again,
        unavailable: again,
    };
    return <Outcome {...OUTCOMES[result.status]} action={actions[result.status]} />;
}

function Waiting({ link, onCancel }: { link: Link; onCancel: () => void }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        await navigator.clipboard.writeText(link.url);
        setCopied(true);
    };

    return (
        <>
            <Heading className="text-[30px] leading-[1.12] sm:text-[38px]">Envía este enlace a la persona</Heading>
            <p className="mt-3.5 max-w-[620px] text-base leading-relaxed text-ink-soft sm:text-[17px]">
                Al abrirlo, su cartera le preguntará si quiere demostrar que está en el padrón de Madrid. Tú no verás
                quién es.
            </p>

            <section className="mt-7 max-w-[620px] rounded-[14px] border border-line bg-surface p-[18px] sm:p-[22px]">
                <p className="text-[13px] text-ink-mute">Enlace</p>
                <p className="mt-1 mb-4 font-mono text-sm leading-normal wrap-anywhere">{link.url}</p>
                <Button variant="primary" onClick={copy} className="h-11 w-full sm:w-auto">
                    <span aria-live="polite">{copied ? 'Copiado' : 'Copiar enlace'}</span>
                </Button>
            </section>

            <div role="status" className="mt-5 flex max-w-[620px] items-center gap-3.5">
                <Badge tone="neutral" icon="clock" />
                <div className="min-w-0">
                    <p className="font-semibold">Esperando la respuesta…</p>
                    <p className="mt-0.5 text-sm leading-normal text-ink-mute">
                        Vale para una sola persona y hasta las {time(link.until)}.
                    </p>
                </div>
            </div>

            <div className="mt-9 max-w-[620px] border-t border-line-soft pt-5 sm:mt-11">
                <h2 className="font-semibold tracking-tight">No cierres esta página</h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-mute">
                    La respuesta llega aquí y no se guarda. Si la cierras, tendrás que crear otro enlace.
                </p>
            </div>
            <Button onClick={onCancel} className="mt-6 h-11 w-full sm:w-auto">
                Cancelar
            </Button>
        </>
    );
}

function Proven({ result, at, onAnother }: { result: Confirmed; at: Date; onAnother: () => void }) {
    const { municipality, organism, authority, expiresAt } = result;

    return (
        <>
            <div className="flex items-start gap-4 sm:items-center">
                <Badge tone="brand" icon="check" />
                <Heading className="text-[28px] leading-[1.12] sm:text-4xl">Empadronamiento confirmado</Heading>
            </div>
            <Facts
                data={[
                    ['Municipio', municipality],
                    ['Demostrado', `Hoy, a las ${time(at)}`],
                    ['Lo confirma', organism],
                    // Caduca al empezar un día: el último que vale es el anterior.
                    ['Válido hasta', longDay(new Date(expiresAt.getTime() - 1))],
                ]}
            />

            <section className="mt-8">
                <h2 className="font-semibold tracking-tight">Qué se ha comprobado</h2>
                <ul className="mt-3.5 grid gap-x-7 gap-y-3.5 sm:grid-cols-2">
                    <Check
                        title="Es de quien ha abierto el enlace"
                        text="Lo ha demostrado con la cartera que lo pidió."
                    />
                    <Check title={`Lo emitió el ${shortName(organism)}`} text="Con una clave en vigor ese día." />
                    <Check
                        title="Quien lo emitió está certificado"
                        text={`Por ${withArticle(shortName(authority))}, que el registrador aceptó.`}
                    />
                    <Check title="Sigue vigente" text="Nadie lo ha revocado. Consultado ahora mismo." />
                </ul>
            </section>

            <div className="mt-7 border-t border-line-soft pt-5">
                <h2 className="font-semibold tracking-tight">Ten en cuenta</h2>
                <p className="mt-1 max-w-[620px] text-sm leading-relaxed text-ink-mute">
                    No sabes quién es. Si el enlace le llegó a otra persona, puede que haya contestado ella.
                </p>
            </div>
            <Button onClick={onAnother} className="mt-6 w-full sm:w-auto">
                Comprobar otro
            </Button>
        </>
    );
}

const OUTCOMES: Record<Exclude<Result['status'], 'confirmed'>, Omit<OutcomeProps, 'action'>> = {
    expired: {
        tone: 'neutral',
        icon: 'clock',
        title: 'El enlace ha caducado',
        text: 'Nadie ha contestado a tiempo. Crea otro y envíaselo.',
    },
    revoked: {
        tone: 'danger',
        icon: 'ban',
        title: 'Revocado o caducado',
        text: 'El certificado que ha presentado ya no es válido. Dile que pida uno nuevo.',
    },
    mismatch: {
        tone: 'danger',
        icon: 'cross',
        title: 'No se ha podido confirmar',
        text: 'La respuesta no cuadra con el registro. No te fíes de ella.',
    },
    preparing: {
        tone: 'neutral',
        icon: 'clock',
        title: 'En preparación',
        text: 'El certificado todavía no está en el registro. Suele tardar menos de un minuto.',
    },
    unavailable: {
        tone: 'warning',
        icon: 'offline',
        title: 'No se puede comprobar ahora',
        text: 'El registro no responde. Eso no significa que el certificado no sea válido.',
    },
};
