import { Alert, Button, Heading } from '@comun/ui/components';
import { type FormEvent, type ReactNode, useState } from 'react';
import type { AnswerMessage, Pending } from '../messages.js';
import { Screen } from './pieces.js';

/** Una petición de la página, con sus dos botones. `run` hace lo que se pide; al terminar, la ventana se cierra. */
export function Request({
    pending,
    header = 'Petición',
    title,
    action,
    reject = 'Rechazar',
    check,
    run,
    children,
}: {
    pending: Pending;
    header?: string;
    title: string;
    action: string;
    reject?: string;
    /** Qué falta en lo que se ha escrito. */
    check?: (form: FormData) => string | null;
    run: (form: FormData) => Promise<AnswerMessage['answer']>;
    children: ReactNode;
}) {
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);

    // La página cuenta lo que ha pasado: aquí no queda nada.
    const close = async (answer: AnswerMessage['answer']) => {
        await chrome.runtime.sendMessage<AnswerMessage>({ type: 'answer', id: pending.id, answer });
        window.close();
    };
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
        await close(answer);
    };

    return (
        <Screen
            title={header}
            footer={
                <>
                    <Button onClick={() => close('rejected')} disabled={busy}>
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
