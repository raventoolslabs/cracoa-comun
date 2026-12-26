import type { ReceiptMessage, ReceiveMessage } from './messages.js';

// Aislado de la página: solo pasa mensajes. Quién los manda y qué piden lo comprueba background.ts.
(() => {
    window.addEventListener('message', ({ source, data }: MessageEvent<ReceiveMessage>) => {
        if (source !== window || data?.type !== 'receive') return;
        const { type, id, offer } = data;
        const failed: ReceiptMessage = { type: 'receipt', id, receipt: 'failed' };
        // Falla si la extensión se ha actualizado con la página abierta.
        const send = async () => chrome.runtime.sendMessage({ type, id, offer });
        send().catch(() => window.postMessage(failed, window.location.origin));
    });
    chrome.runtime.onMessage.addListener((message: ReceiptMessage) => {
        window.postMessage(message, window.location.origin);
    });
})();
