// El recurso de ejemplo: sustitúyelo por los de la app. Cada fila es de una organización de Cracoa.
export interface Item {
    id: string;
    organization: string;
    title: string;
    notes: string;
    // El usuario de Cracoa que lo creó.
    createdBy: string;
    createdAt: Date;
}

// Quién actúa: el usuario de la sesión en la API, o aquel en cuyo nombre llama el agente en el MCP.
export interface Caller {
    organization: string;
    userId: string;
}

export const ITEM_TITLE_MAX = 200;
export const ITEM_NOTES_MAX = 2_000;

export const itemErrors = ({ title, notes }: { title?: unknown; notes?: unknown }): string[] => [
    ...(typeof title !== 'string' || !title.trim() || title.length > ITEM_TITLE_MAX
        ? [`title is required, up to ${ITEM_TITLE_MAX} characters`]
        : []),
    ...(notes !== undefined && (typeof notes !== 'string' || notes.length > ITEM_NOTES_MAX)
        ? [`notes must be text, up to ${ITEM_NOTES_MAX} characters`]
        : []),
];
