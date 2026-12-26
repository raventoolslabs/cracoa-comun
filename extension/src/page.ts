import type { WALLET_VERSION } from '@comun/core/issuance';
import type { ReceiptMessage, ReceiveMessage } from './messages.js';

// En el mundo de la página: es lo único de la cartera que ella puede tocar. En una función, porque es un script clásico y
// lo que declarase fuera sería global.
(() => {
    // Aquí no se puede importar.
    const version: typeof WALLET_VERSION = 2;
    const receive = (offer: unknown) =>
        new Promise((resolve) => {
            const id = crypto.randomUUID();
            const listen = ({ source, data }: MessageEvent<ReceiptMessage>) => {
                if (source !== window || data?.type !== 'receipt' || data.id !== id) return;
                window.removeEventListener('message', listen);
                resolve(data.receipt);
            };
            window.addEventListener('message', listen);
            window.postMessage({ type: 'receive', id, offer } satisfies ReceiveMessage, window.location.origin);
        });

    Object.defineProperty(window, 'comun', { value: Object.freeze({ receive, version }) });
})();
