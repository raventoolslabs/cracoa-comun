'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ASSISTANT_CHANGED, CracoaAssistant, useCracoaUser } from '@raventoolslabs/cracoa-app-kit/react';
import { Alert, Button, ComunIcon, Pill } from '@comun/ui/components';

const APP = 'comun';
// fetch no añade el basePath: la API de la app cuelga de /comun/api.
const API = `/${APP}/api`;

type Item = { id: string; title: string; notes: string; createdAt: string };

// ponytail: el ejemplo item de la plantilla, hasta que la administración de organismos lo sustituya (COMUN-22).
export default function ItemsPage() {
    const me = useCracoaUser(APP);
    const [items, setItems] = useState<Item[]>([]);
    const [title, setTitle] = useState('');
    const [summary, setSummary] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const res = await fetch(`${API}/items`);
        if (res.ok) setItems(((await res.json()) as { items: Item[] }).items);
    }, []);

    useEffect(() => {
        void load();
        // Lo que el agente cambió al confirmarlo en el asistente.
        window.addEventListener(ASSISTANT_CHANGED, load);
        return () => window.removeEventListener(ASSISTANT_CHANGED, load);
    }, [load]);

    const create = async (event: FormEvent) => {
        event.preventDefault();
        setError(null);

        const res = await fetch(`${API}/items`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ title }),
        });

        if (!res.ok) return setError(((await res.json()) as { error: string }).error);
        setTitle('');
        await load();
    };

    const summarize = async () => {
        setBusy(true);
        setError(null);

        const res = await fetch(`${API}/items/summary`, { method: 'POST' });
        const body = (await res.json()) as { text?: string; error?: string };

        setBusy(false);
        if (res.ok) setSummary(body.text ?? '');
        else setError(body.error ?? 'No se pudo resumir');
    };

    if (me === null) return <main className="mx-auto max-w-3xl px-4 py-8">No tienes acceso a Cracoa Común.</main>;

    return (
        <div className="min-h-screen bg-canvas text-ink">
            <header className="border-b border-line-soft">
                <div className="mx-auto flex max-w-[1200px] items-center gap-3 px-4 py-3.5 sm:px-8 sm:py-[18px]">
                    <ComunIcon />
                    <div className="min-w-0 flex-1">
                        <div className="text-[17px] font-semibold tracking-tight">Cracoa Común</div>
                        <div className="hidden truncate text-[12.5px] text-ink-mute sm:block">
                            {me ? `${me.user.name ?? me.user.email} · ${me.user.organization?.name}` : '…'}
                        </div>
                    </div>
                    <Pill tone="warning">Prueba, sin validez legal</Pill>
                </div>
            </header>

            <main className="mx-auto max-w-[720px] px-4 pt-5 pb-24 sm:px-8 sm:pt-8">
                <form onSubmit={create} className="flex gap-2.5">
                    <input
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        placeholder="Nuevo item"
                        maxLength={200}
                        className="h-10 min-w-0 flex-1 rounded-[10px] border border-line bg-canvas px-3 text-sm text-ink placeholder:text-ink-mute focus:border-brand focus:outline-none"
                    />
                    <Button type="submit" variant="primary" disabled={!title.trim()}>
                        Añadir
                    </Button>
                </form>
                {error && (
                    <div className="mt-4">
                        <Alert>{error}</Alert>
                    </div>
                )}

                <ul className="mt-4 divide-y divide-line-soft">
                    {items.map((item) => (
                        <li key={item.id} className="py-3 text-sm">
                            {item.title}
                        </li>
                    ))}
                </ul>

                <Button className="mt-4" onClick={summarize} disabled={busy || items.length === 0}>
                    {busy ? 'Resumiendo…' : 'Resumir con IA'}
                </Button>
                {summary && <p className="mt-3 text-sm text-ink-soft">{summary}</p>}
            </main>

            {/* El asistente de Cracoa, que sabe qué hay en pantalla y opera la app por su MCP. */}
            <CracoaAssistant
                app={APP}
                title="Asistente de Cracoa Común"
                screen={{ view: 'items', items: items.slice(0, 20).map((item) => item.title) }}
            />
        </div>
    );
}
