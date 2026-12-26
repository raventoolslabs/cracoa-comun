'use client';

import { type FormEvent, useState } from 'react';
import { Alert, Button, Modal, ModalFooter } from '@comun/ui/components';
import type { ApiError } from '../../lib/admin';
import { useRegistry } from './registry-context';

export const PageHeader = ({
    title,
    text,
    back,
    children,
}: {
    title: string;
    text?: string;
    back?: React.ReactNode;
    children?: React.ReactNode;
}) => (
    <div className="flex flex-wrap items-center justify-between gap-3.5">
        <div className="min-w-0">
            {back}
            <h1 className="text-[26px] leading-[1.15] font-semibold text-balance sm:text-[30px]">{title}</h1>
            {text && <p className="mt-2 text-sm leading-relaxed text-ink-mute">{text}</p>}
        </div>
        {children}
    </div>
);

/** La columna de los botones: su título solo lo dice el lector de pantalla. */
export const ACTIONS = 'Acciones';

interface Column {
    title: string;
    /** Lo que precede al dato en el móvil, donde no hay cabecera. */
    label?: string;
    width: string;
}

/** Una tabla que en el móvil se lee como una lista. La primera celda es la cabecera de su fila. */
export const Table = ({
    columns,
    rows,
}: {
    columns: readonly Column[];
    rows: readonly { key: string; cells: readonly React.ReactNode[] }[];
}) => (
    <div className="mt-5 md:mt-6 md:overflow-clip md:rounded-[14px] md:border md:border-line">
        <table className="w-full border-collapse text-left text-sm leading-normal max-md:block">
            <thead className="max-md:hidden">
                <tr className="border-b border-line bg-surface text-[13px] text-ink-mute">
                    {columns.map(({ title, width }) => (
                        <th key={title} scope="col" className={`px-4 py-3 font-medium ${width}`}>
                            {title === ACTIONS ? <span className="sr-only">{title}</span> : title}
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody className="divide-y divide-line-soft max-md:block max-md:border-y max-md:border-line-soft">
                {rows.map(({ key, cells }) => (
                    <tr key={key} className="max-md:flex max-md:flex-col max-md:items-start max-md:gap-1.5 max-md:py-4">
                        {cells.map((cell, i) => {
                            const Cell = i === 0 ? 'th' : 'td';
                            return (
                                <Cell
                                    key={columns[i].title}
                                    scope={i === 0 ? 'row' : undefined}
                                    className="font-normal max-md:text-ink-mute md:px-4 md:py-3.5"
                                >
                                    {columns[i].label && <span className="md:hidden">{columns[i].label} </span>}
                                    {cell}
                                </Cell>
                            );
                        })}
                    </tr>
                ))}
            </tbody>
        </table>
    </div>
);

export const Named = ({ name, detail }: { name: React.ReactNode; detail: string }) => (
    <>
        <strong className="font-semibold text-ink">{name}</strong>
        <br />
        <span className="text-[13px] text-ink-mute">{detail}</span>
    </>
);

interface ActionDialogProps {
    open: boolean;
    onClose: () => void;
    title: string;
    action: string;
    danger?: boolean;
    onSubmit: (form: FormData) => Promise<void>;
    children: React.ReactNode;
}

/** Un diálogo que hace algo en el registro y, si sale bien, lo vuelve a leer y se cierra. */
export const ActionDialog = ({ open, onClose, title, ...form }: ActionDialogProps) => (
    <Modal open={open} onClose={onClose} title={title}>
        {/* Modal lo monta al abrir: cada vez empieza sin errores. */}
        <ActionForm title={title} onClose={onClose} {...form} />
    </Modal>
);

function ActionForm({ title, action, danger, onClose, onSubmit, children }: Omit<ActionDialogProps, 'open'>) {
    const { reload } = useRegistry();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await onSubmit(new FormData(event.currentTarget));
        } catch (failure) {
            setBusy(false);
            return setError((failure as ApiError).message);
        }
        await reload();
        onClose();
    };

    return (
        <form onSubmit={submit}>
            <div className="px-6 pt-[22px]">
                <h2 className="text-lg font-semibold">{title}</h2>
                <div className="mt-3 flex flex-col gap-4 text-sm leading-relaxed text-ink-soft">
                    {children}
                    {error && <Alert>{error}</Alert>}
                </div>
            </div>
            <ModalFooter>
                <Button onClick={onClose} disabled={busy}>
                    Cancelar
                </Button>
                <Button type="submit" variant={danger ? 'danger' : 'primary'} disabled={busy}>
                    {busy ? 'Un momento…' : action}
                </Button>
            </ModalFooter>
        </form>
    );
}

export const textOf = (form: FormData, name: string): string => String(form.get(name) ?? '').trim();
