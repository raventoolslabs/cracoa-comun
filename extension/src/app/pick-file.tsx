import { Button } from '@comun/ui/components';
import { type DragEvent, useRef } from 'react';

/** Elegir un archivo o arrastrarlo. En un móvil no se arrastra: `narrow` es lo que dice allí. */
export function PickFile({
    accept,
    action,
    narrow,
    hint,
    onPick,
}: {
    accept: string;
    action: string;
    narrow: string;
    hint: string;
    onPick: (file: File) => void;
}) {
    const input = useRef<HTMLInputElement>(null);
    const drop = (event: DragEvent) => {
        event.preventDefault();
        const [file] = event.dataTransfer.files;
        if (file) onPick(file);
    };

    return (
        <div
            onDragOver={(event) => event.preventDefault()}
            onDrop={drop}
            className="mt-7 flex min-h-[190px] max-w-[620px] flex-col items-center justify-center gap-3.5 rounded-[14px] border-[1.5px] border-dashed border-ink-mute bg-surface p-6 text-center"
        >
            <p className="text-[15px] leading-normal text-ink-soft">
                <span className="hidden sm:inline">Arrastra aquí el archivo o elígelo.</span>
                <span className="sm:hidden">{narrow}</span>
            </p>
            <Button variant="primary" className="h-11 px-5" onClick={() => input.current?.click()}>
                {action}
            </Button>
            <input
                ref={input}
                type="file"
                accept={accept}
                className="hidden"
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    // Para poder elegir otra vez el mismo.
                    event.target.value = '';
                    if (file) onPick(file);
                }}
            />
            <p className="text-[13px] text-ink-mute">{hint}</p>
        </div>
    );
}
