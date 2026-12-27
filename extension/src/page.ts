import type { WALLET_VERSION } from '@comun/core/issuance';
import type { AnswerMessage, RequestMessage, UpdateMessage } from './messages.js';

// En el mundo de la página: es lo único de la cartera que ella puede tocar. En una función, porque es un script clásico y
// lo que declarase fuera sería global.
(() => {
    // Aquí no se puede importar.
    const version: typeof WALLET_VERSION = 3;
    const ask = (type: RequestMessage['type']) => (request: unknown) =>
        new Promise((resolve) => {
            const id = crypto.randomUUID();
            const listen = ({ source, data }: MessageEvent<AnswerMessage>) => {
                if (source !== window || data?.type !== 'answer' || data.id !== id) return;
                window.removeEventListener('message', listen);
                resolve(data.answer);
            };
            window.addEventListener('message', listen);
            window.postMessage({ type, id, request } satisfies RequestMessage, window.location.origin);
        });

    Object.defineProperty(window, 'comun', {
        value: Object.freeze({
            receive: ask('receive'),
            present: ask('present'),
            createSignature: ask('createSignature'),
            update: () => window.postMessage({ type: 'update' } satisfies UpdateMessage, window.location.origin),
            version,
        }),
    });
})();
