/** Códigos que caducan y valen una sola vez. */
export interface OneTimeStore<T> {
    /** Guarda el valor y devuelve el código. Si no se le da uno, es imposible de adivinar. */
    issue(value: T, code?: string): string;
    has(code: string): boolean;
    /** El valor, sin gastarlo. */
    peek(code: string): T | null;
    /** El valor; null si no existe, ha caducado o ya se usó. */
    take(code: string): T | null;
}
