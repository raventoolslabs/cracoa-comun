import { ISSUER_URL, PUBLIC_URL } from './config.js';
import { parseIdNumber } from '@comun/core/disclosure';
import { CONFIGURATION_ID, type OfferRequest, SIGNATURE_ID } from '@comun/core/issuance';
import { readOffer } from './issuance.js';
import type { AnswerMessage, Pending, RequestMessage, UpdateMessage } from './messages.js';
import { readRequest } from './presentation.js';
import { lock, LOCK_ALARM, saveUpdateTab, takeUpdated } from './storage.js';
import { savedFolder } from './update.js';

const { session } = chrome.storage;

const pendingRequest = async () => (await session.get<{ pending?: Pending }>('pending')).pending;

const send = async (tabId: number, id: string, answer: AnswerMessage['answer']) => {
    const message: AnswerMessage = { type: 'answer', id, answer };
    // La página puede haberse cerrado.
    await chrome.tabs.sendMessage(tabId, message).catch(() => {});
};

const settle = async ({ tabId, id }: Pending, answer: AnswerMessage['answer']) => {
    await session.remove('pending');
    await send(tabId, id, answer);
};

/** Lo que se pide, ya comprobado; null si no está bien formado. */
const read = ({ type, id, request }: RequestMessage, tabId: number): Pending | null => {
    if (type === 'present') {
        const wanted = readRequest(request);
        return wanted && { type, id, tabId, request: wanted };
    }
    const { offer, person } = (request ?? {}) as Partial<OfferRequest>;
    if (type === 'createSignature') {
        const code = readOffer(offer, ISSUER_URL, SIGNATURE_ID);
        return code ? { type, id, tabId, code } : null;
    }
    const code = readOffer(offer, ISSUER_URL, CONFIGURATION_ID);
    const { idNumber, name } = person ?? {};
    if (!code || typeof idNumber !== 'string' || parseIdNumber(idNumber) !== idNumber) return null;
    if (typeof name !== 'string' || name.length > 200) return null;
    return { type, id, tabId, code, person: { idNumber, name } };
};

const open = async (message: RequestMessage, tabId: number) => {
    const pending = read(message, tabId);
    if (!pending) return send(tabId, message.id, 'failed');

    // De una en una: la nueva sustituye a la que siguiera abierta.
    const previous = await pendingRequest();
    if (previous) {
        await settle(previous, 'rejected');
        if (previous.windowId) await chrome.windows.remove(previous.windowId).catch(() => {});
    }

    await session.set({ pending });
    const opened = await chrome.windows.create({ url: 'index.html#request', type: 'popup', width: 376, height: 640 });
    if ((await pendingRequest())?.id === pending.id) {
        await session.set({ pending: { ...pending, windowId: opened?.id } });
    }
};

/** La cartera, como si se pulsara su icono. */
const openWallet = () =>
    // Hasta Chrome 127 no se puede abrir desde aquí.
    chrome.action.openPopup().catch(() => chrome.tabs.create({ url: 'index.html' }));

const openUpdate = async (tabId: number) => {
    await saveUpdateTab(tabId);
    await openWallet();
};

chrome.runtime.onMessage.addListener((message: RequestMessage | UpdateMessage | AnswerMessage, sender) => {
    if (message.type !== 'answer') {
        // El permiso de Chrome no distingue puertos, y un marco dentro de otra página no puede pedir nada.
        const allowed = sender.origin === new URL(PUBLIC_URL).origin && sender.frameId === 0;
        if (!allowed || sender.tab?.id === undefined) return;
        void (message.type === 'update' ? openUpdate(sender.tab.id) : open(message, sender.tab.id));
    } else if (sender.origin === new URL(chrome.runtime.getURL('')).origin) {
        void pendingRequest().then((pending) => {
            if (pending?.id === message.id) return settle(pending, message.answer);
        });
    }
});

chrome.alarms.onAlarm.addListener(({ name }) => {
    if (name === LOCK_ALARM) void lock();
});

// Cerrar la ventana sin contestar es rechazar.
chrome.windows.onRemoved.addListener(async (windowId) => {
    const pending = await pendingRequest();
    if (pending?.windowId === windowId) await settle(pending, 'rejected');
});

chrome.runtime.onInstalled.addListener(async () => {
    const { updated } = await chrome.storage.local.get<{ updated?: number | 'wallet' }>('updated');
    if (typeof updated === 'number') {
        // La página de la web sigue hablando con la versión anterior.
        await takeUpdated();
        await chrome.tabs.reload(updated).catch(() => {});
    } else if (updated) {
        // Lo dice ella, y lo borra.
        await openWallet();
    } else if (!(await savedFolder())) {
        await chrome.tabs.create({ url: 'index.html#folder' });
    }
});
