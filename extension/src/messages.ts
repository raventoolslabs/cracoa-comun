import type { Created, OfferRequest, PresentationRequest, Presented, Receipt } from '@comun/core/issuance';

/** De la página a la extensión: pedir un certificado, demostrar uno o crear la firma. `request`, sin comprobar. */
export interface RequestMessage {
    type: 'receive' | 'present' | 'createSignature';
    id: string;
    request: unknown;
}

/** De la página a la extensión: hay que actualizar la cartera. No se contesta: al acabar, ella recarga la página. */
export interface UpdateMessage {
    type: 'update';
}

/** De la ventana de la cartera a background.ts y, de ahí, a la página. */
export interface AnswerMessage {
    type: 'answer';
    id: string;
    answer: Receipt | Presented | Created;
}

/** La petición que espera respuesta, en chrome.storage.session: Chrome para background.ts cuando está inactivo. */
export type Pending = { id: string; tabId: number; windowId?: number } & (
    | { type: 'receive'; code: string; person: OfferRequest['person'] }
    | { type: 'createSignature'; code: string }
    | { type: 'present'; request: PresentationRequest }
);
