import type { AnswerMessage, RequestMessage, UpdateMessage } from './messages.js';

// Aislado de la página: solo pasa mensajes. Quién los manda y qué piden lo comprueba background.ts.
(() => {
    const types: (RequestMessage | UpdateMessage)['type'][] = ['receive', 'present', 'createSignature', 'update'];
    window.addEventListener('message', ({ source, data }: MessageEvent<RequestMessage>) => {
        if (source !== window || !types.includes(data?.type)) return;
        const { type, id, request } = data;
        const failed: AnswerMessage = { type: 'answer', id, answer: 'failed' };
        // Falla si la extensión se ha actualizado con la página abierta.
        const send = async () => chrome.runtime.sendMessage({ type, id, request });
        send().catch(() => window.postMessage(failed, window.location.origin));
    });
    chrome.runtime.onMessage.addListener((message: AnswerMessage) => {
        window.postMessage(message, window.location.origin);
    });
})();
