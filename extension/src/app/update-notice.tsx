import { Button } from '@comun/ui/components';
import { openFolderTab, type UpdateState } from './use-update.js';

const TONE = {
    brand: 'border-brand/25 bg-brand/10',
    warning: 'border-warning/25 bg-warning/10',
    danger: 'border-danger/25 bg-danger/10',
};

/** El aviso de la portada: hay una versión nueva, o falta algo para poder instalarla. */
export function UpdateNotice({
    state,
    signed,
    onUpdate,
}: {
    state: UpdateState;
    signed: boolean;
    onUpdate: () => void;
}) {
    if (state === 'none') return null;
    const notices: Record<typeof state, { tone?: keyof typeof TONE; title: string; text: string; action?: string }> = {
        folder: {
            title: 'Prepara las actualizaciones',
            text: 'Dile una vez en qué carpeta está la cartera.',
            action: 'Elegir la carpeta',
        },
        available: {
            title: 'Hay una versión nueva',
            text: signed ? 'Tu identidad y tu firma se conservan.' : 'Tu identidad se conserva.',
            action: 'Actualizar ahora',
        },
        busy: {
            title: 'Actualizando la cartera',
            text: 'Se cierra y se vuelve a abrir sola en unos segundos.',
            action: 'Actualizando…',
        },
        updated: {
            title: 'Cartera actualizada',
            text: `Ya tienes la versión ${chrome.runtime.getManifest().version}.`,
        },
        offline: {
            tone: 'warning',
            title: 'No se ha actualizado',
            text: 'No se ha podido descargar. La que tienes sigue funcionando.',
            action: 'Volver a intentarlo',
        },
        half: {
            tone: 'danger',
            title: 'Se ha quedado a medias',
            text: 'No se han guardado todos los archivos. Inténtalo antes de cerrar el navegador.',
            action: 'Volver a intentarlo',
        },
    };
    const { tone = 'brand', title, text, action } = notices[state];

    return (
        <section role="status" className={`rounded-[14px] border p-4 ${TONE[tone]}`}>
            <h2 className="text-base font-semibold tracking-tight">{title}</h2>
            <p className="mt-1 text-[13.5px] leading-relaxed text-ink-soft">{text}</p>
            {action && (
                <Button
                    onClick={state === 'folder' ? openFolderTab : onUpdate}
                    disabled={state === 'busy'}
                    className="mt-3.5 h-11 w-full"
                >
                    {action}
                </Button>
            )}
        </section>
    );
}
