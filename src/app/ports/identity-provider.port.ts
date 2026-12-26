export interface IdentityRequest {
    /** El identificador al que contestará la respuesta. */
    id: string;
    /** Adónde la envía el navegador. */
    url: string;
    message: string;
}

/** Quien comprueba la identidad de una persona: Cl@ve. */
export interface IdentityProvider {
    request(): Promise<IdentityRequest>;
    /** El DNI o NIE que certifica la respuesta. Lanza IdentificationError si no es buena o no contesta a `requestId`. */
    identify(response: string, requestId: string): Promise<string>;
}
