/** Quién actúa, según la sesión de Cracoa. */
export interface Caller {
    organization: string;
    userId: string;
    /** Para enseñarlo a los demás administradores. */
    name: string;
}
