import type { Receipt } from '@comun/core/issuance';
import { ISSUER_URL, PUBLIC_URL } from './config.js';
import { readOffer } from './issuance.js';
import type { Pending, ReceiptMessage, ReceiveMessage } from './messages.js';

const { session } = chrome.storage;

const pendingOffer = async () => (await session.get<{ pending?: Pending }>('pending')).pending;

const answer = async (tabId: number, id: string, receipt: Receipt) => {
    const message: ReceiptMessage = { type: 'receipt', id, receipt };
    // La página puede haberse cerrado.
    await chrome.tabs.sendMessage(tabId, message).catch(() => {});
};

const settle = async ({ tabId, id }: Pending, receipt: Receipt) => {
    await session.remove('pending');
    await answer(tabId, id, receipt);
};

const receive = async ({ id, offer }: ReceiveMessage, tabId: number) => {
    const code = readOffer(offer, ISSUER_URL);
    if (!code) return answer(tabId, id, 'failed');

    // De una en una: la nueva sustituye a la que siguiera abierta.
    const previous = await pendingOffer();
    if (previous) {
        await settle(previous, 'rejected');
        if (previous.windowId) await chrome.windows.remove(previous.windowId).catch(() => {});
    }

    const pending: Pending = { id, code, tabId };
    await session.set({ pending });
    const opened = await chrome.windows.create({ url: 'index.html#receive', type: 'popup', width: 376, height: 640 });
    if ((await pendingOffer())?.id === id) await session.set({ pending: { ...pending, windowId: opened?.id } });
};

chrome.runtime.onMessage.addListener((message: ReceiveMessage | ReceiptMessage, sender) => {
    if (message.type === 'receive') {
        // El permiso de Chrome no distingue puertos, y un marco dentro de otra página no puede pedir nada.
        const allowed = sender.origin === new URL(PUBLIC_URL).origin && sender.frameId === 0;
        if (allowed && sender.tab?.id !== undefined) void receive(message, sender.tab.id);
    } else if (sender.origin === new URL(chrome.runtime.getURL('')).origin) {
        void pendingOffer().then((pending) => {
            if (pending?.id === message.id) return settle(pending, message.receipt);
        });
    }
});

// Cerrar la ventana sin contestar es rechazar.
chrome.windows.onRemoved.addListener(async (windowId) => {
    const pending = await pendingOffer();
    if (pending?.windowId === windowId) await settle(pending, 'rejected');
});
