'use client';

import { useEffect, useState } from 'react';
import { Alert, Button, ButtonLink, Pill } from '@comun/ui/components';
import { day } from '../../../lib/format';
import { PUBLIC_API } from '../../../lib/registry';
import { ACTIONS, Named, PageHeader, Table } from '../pieces';

interface Announcement {
    documentId: string;
    csv: string;
    number: string;
    publishedOn: string;
    title: string;
    anchoredAt: string | null;
}

const COLUMNS = [
    { title: 'Anuncio', width: 'w-[42%]' },
    { title: 'Publicado', label: 'Publicado el', width: 'w-[16%]' },
    { title: 'Sello de fecha', label: 'Sello de fecha:', width: 'w-[16%]' },
    { title: ACTIONS, width: 'w-[26%]' },
];

export default function AnnouncementsPage() {
    const [announcements, setAnnouncements] = useState<Announcement[] | 'error' | null>(null);
    useEffect(() => {
        // Son públicos: los mismos que lee la zona pública.
        fetch(`${PUBLIC_API}/announcements`)
            .then(async (res) => {
                if (!res.ok) throw new Error(res.statusText);
                setAnnouncements(((await res.json()) as { announcements: Announcement[] }).announcements);
            })
            .catch(() => setAnnouncements('error'));
    }, []);

    return (
        <>
            <PageHeader title="Anuncios" text="Se publican solos al confirmar un cambio en el registro." />
            <div className="mt-6">
                {!announcements && (
                    <p role="status" className="text-sm text-ink-mute">
                        Leyendo el boletín…
                    </p>
                )}
                {announcements === 'error' && <Alert>El boletín no está disponible ahora.</Alert>}
                {announcements?.length === 0 && <p className="text-sm text-ink-mute">Todavía no hay ningún anuncio.</p>}
            </div>
            {Array.isArray(announcements) && announcements.length > 0 && (
                <Table
                    columns={COLUMNS}
                    rows={announcements.map(({ documentId, csv, number, publishedOn, title, anchoredAt }) => ({
                        key: documentId,
                        cells: [
                            <Named key="title" name={title} detail={`N.º ${number}`} />,
                            day(publishedOn),
                            anchoredAt ? <Pill tone="brand">Confirmado</Pill> : <Pill>Pendiente</Pill>,
                            <div key="actions" className="flex gap-2 max-md:mt-1">
                                <ButtonLink
                                    href={`${PUBLIC_API}/announcements/${documentId}/pdf`}
                                    target="_blank"
                                    aria-label={`Ver el anuncio ${number}`}
                                >
                                    Ver
                                </ButtonLink>
                                <CopyButton text={csv} label={`Copiar el código del anuncio ${number}`} />
                            </div>,
                        ],
                    }))}
                />
            )}
        </>
    );
}

function CopyButton({ text, label }: { text: string; label: string }) {
    const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
    const copy = async () => {
        const copied = await navigator.clipboard.writeText(text).then(
            () => true,
            () => false,
        );
        setState(copied ? 'copied' : 'failed');
        setTimeout(() => setState('idle'), 2000);
    };

    return (
        <Button aria-label={state === 'idle' ? label : undefined} aria-live="polite" onClick={copy}>
            {{ idle: 'Copiar código', copied: 'Copiado', failed: 'No se pudo copiar' }[state]}
        </Button>
    );
}
