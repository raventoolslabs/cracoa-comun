import { Alert, Button, Heading } from '@comun/ui/components';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { hasIdentity, isEmpty, type Open } from '../identity.js';
import type { AnswerMessage, Pending } from '../messages.js';
import { lock } from '../storage.js';
import { idLabel, Intro, Screen } from './pieces.js';
import { UnlockRequest } from './unlock.js';
import { useOpen } from './use-open.js';

type Answer = AnswerMessage['answer'];

export const answerTo = ({ id }: Pending, answer: Answer) =>
    chrome.runtime.sendMessage<AnswerMessage>({ type: 'answer', id, answer });

/** La página cuenta lo que ha pasado: aquí no queda nada. */
const close = async (pending: Pending, answer: Answer) => {
    await answerTo(pending, answer);
    window.close();
};

/**
 * Antes de una petición: la cartera, abierta con la identidad de quien la hace. `reason`, lo que se pide. Al demostrar un
 * certificado no se sabe de quién es, y vale cualquiera.
 */
export function WithIdentity({
    pending,
    reason,
    children,
}: {
    pending: Extract<Pending, { type: 'receive' | 'present' }>;
    reason: string;
    children: (open: Open) => ReactNode;
}) {
    const person = pending.type === 'receive' ? pending.person : null;
    const open = useOpen();
    const matches = Boolean(open) && (!person || open!.info.subject.idNumber === person.idNumber);
    const [known, setKnown] = useState(false);
    useEffect(() => {
        if (open === undefined || matches || known) return;
        void (person ? hasIdentity(person.idNumber) : isEmpty().then((empty) => !empty)).then((found) => {
            if (found) setKnown(true);
            else void close(pending, 'noIdentity');
        });
    }, [open, matches, known, person, pending]);

    if (matches) return children(open!);
    if (!known) return null;
    if (open && person) return <OtherIdentity person={person} open={open} pending={pending} />;
    return (
        <UnlockRequest idNumber={person?.idNumber} onCancel={() => close(pending, 'rejected')}>
            {reason}
        </UnlockRequest>
    );
}

const OtherIdentity = ({
    person,
    open,
    pending,
}: {
    person: { idNumber: string; name: string };
    open: Open;
    pending: Pending;
}) => (
    <Screen
        title="Petición"
        footer={
            <>
                <Button onClick={() => close(pending, 'otherIdentity')}>Cancelar</Button>
                <Button variant="primary" onClick={lock}>
                    Cambiar de identidad
                </Button>
            </>
        }
    >
        <Intro badge={{ tone: 'warning', icon: 'wallet' }} title="La cartera está abierta con otra identidad" />
        <dl className="mt-[18px] divide-y divide-line-soft border-y border-line-soft">
            {(
                [
                    ['La petición es de', person],
                    ['La cartera está abierta con', open.info.subject],
                ] as const
            ).map(([label, { name, idNumber }]) => (
                <div key={label} className="py-[11px]">
                    <dt className="text-[13px] text-ink-mute">{label}</dt>
                    <dd className="mt-0.5 text-[14.5px] leading-normal font-medium">
                        {name}
                        <span className="block font-normal text-ink-soft">{idLabel(idNumber)}</span>
                    </dd>
                </div>
            ))}
        </dl>
        <p className="mt-4 text-sm leading-relaxed text-ink-soft">Todavía no se ha pedido nada.</p>
    </Screen>
);

/** Una petición de la página, con sus dos botones. `run` hace lo que se pide; al terminar, la ventana se cierra. */
export function Request({
    pending,
    header = 'Petición',
    title,
    action,
    reject = 'Rechazar',
    check,
    run,
    onDone = (answer) => close(pending, answer),
    children,
}: {
    pending: Pending;
    header?: string;
    title: string;
    action: string;
    reject?: string;
    /** Qué falta en lo que se ha escrito. */
    check?: (form: FormData) => string | null;
    run: (form: FormData) => Promise<Answer>;
    /** Si no, contesta y cierra la ventana. */
    onDone?: (answer: Answer) => Promise<void>;
    children: ReactNode;
}) {
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);

    const accept = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const found = check?.(form) ?? null;
        setProblem(found);
        if (found) return;
        setBusy(true);
        const answer = await run(form).catch((error): 'failed' => {
            console.error(error);
            return 'failed';
        });
        await onDone(answer);
    };

    return (
        <Screen
            title={header}
            footer={
                <>
                    <Button onClick={() => close(pending, 'rejected')} disabled={busy}>
                        {reject}
                    </Button>
                    <Button variant="primary" type="submit" form="request" disabled={busy}>
                        {busy ? 'Un momento…' : action}
                    </Button>
                </>
            }
        >
            <Heading className="text-[21px] leading-tight">{title}</Heading>
            <form id="request" onSubmit={accept}>
                {children}
                {problem && (
                    <div className="mt-4">
                        <Alert>{problem}</Alert>
                    </div>
                )}
            </form>
        </Screen>
    );
}
