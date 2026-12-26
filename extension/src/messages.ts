import type { PresentationRequest, Presented, Receipt } from '@comun/core/issuance';

/** De la página a la extensión: pedir un certificado o demostrar uno. `request`, sin comprobar. */
export interface RequestMessage {
    type: 'receive' | 'present';
    id: string;
    request: unknown;
}

/** De la ventana de la cartera a background.ts y, de ahí, a la página. */
export interface AnswerMessage {
    type: 'answer';
    id: string;
    answer: Receipt | Presented;
}

/** La petición que espera respuesta, en chrome.storage.session: Chrome para background.ts cuando está inactivo. */
export type Pending = { id: string; tabId: number; windowId?: number } & (
    { type: 'receive'; code: string } | { type: 'present'; request: PresentationRequest }
);
