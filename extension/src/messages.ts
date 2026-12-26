export type Receipt = 'saved' | 'rejected' | 'failed';

/** De la página a la extensión. */
export interface ReceiveMessage {
    type: 'receive';
    id: string;
    offer: unknown;
}

/** De la ventana de la cartera a background.ts y, de ahí, a la página. */
export interface ReceiptMessage {
    type: 'receipt';
    id: string;
    receipt: Receipt;
}

/** La oferta que espera respuesta, en chrome.storage.session: Chrome para background.ts cuando está inactivo. */
export interface Pending {
    id: string;
    code: string;
    tabId: number;
    windowId?: number;
}
