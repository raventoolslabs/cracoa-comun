import { Button, Heading } from '@comun/ui/components';
import { type ReactNode, useState } from 'react';
import type { AnswerMessage, Pending } from '../messages.js';
import { Screen } from './pieces.js';

/** Una petición de la página, con sus dos botones. `run` hace lo que se pide; al terminar, la ventana se cierra. */
export function Request({
    pending,
    title,
    action,
    run,
    children,
}: {
    pending: Pending;
    title: string;
    action: string;
    run: () => Promise<AnswerMessage['answer']>;
    children: ReactNode;
}) {
    const [busy, setBusy] = useState(false);

    // La página cuenta lo que ha pasado: aquí no queda nada.
    const close = async (answer: AnswerMessage['answer']) => {
        await chrome.runtime.sendMessage<AnswerMessage>({ type: 'answer', id: pending.id, answer });
        window.close();
    };
    const accept = async () => {
        setBusy(true);
        const answer = await run().catch((error): 'failed' => {
            console.error(error);
            return 'failed';
        });
        await close(answer);
    };

    return (
        <Screen
            title="Petición"
            footer={
                <>
                    <Button onClick={() => close('rejected')} disabled={busy}>
                        Rechazar
                    </Button>
                    <Button variant="primary" onClick={accept} disabled={busy}>
                        {busy ? 'Un momento…' : action}
                    </Button>
                </>
            }
        >
            <Heading className="text-[21px] leading-tight">{title}</Heading>
            {children}
        </Screen>
    );
}
