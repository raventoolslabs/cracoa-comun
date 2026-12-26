/** Códigos que caducan y valen una sola vez. */
export interface OneTimeStore<T> {
    /** Guarda el valor y devuelve el código, imposible de adivinar. */
    issue(value: T): string;
    has(code: string): boolean;
    /** El valor; null si no existe, ha caducado o ya se usó. */
    take(code: string): T | null;
}
