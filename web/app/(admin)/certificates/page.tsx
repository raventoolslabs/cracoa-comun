'use client';

import { type FormEvent, useState } from 'react';
import { documentIdOf, parseCsv } from '@comun/core/csv';
import { Alert, Button, Field, Pill } from '@comun/ui/components';
import { send } from '../../../lib/admin';
import { dayOf } from '../../../lib/format';
import { readRecord } from '../../../lib/registry';
import { ActionDialog, PageHeader, textOf } from '../pieces';
import { useRegistry } from '../registry-context';

const CERTIFICATE = 11;

const STATUS = {
    active: { tone: 'brand', label: 'Vigente' },
    revoked: { tone: 'danger', label: 'Revocado' },
    expired: { tone: 'neutral', label: 'Caducado' },
} as const;

type Found = NonNullable<Awaited<ReturnType<typeof readRecord>>> & { documentId: string };

export default function CertificatesPage() {
    const { registry } = useRegistry();
    const [found, setFound] = useState<Found | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [revoking, setRevoking] = useState(false);

    const read = async (documentId: string) => {
        const record = await readRecord(documentId);
        if (!record) return setError('No está en el registro. Si se acaba de emitir, espera un minuto.');
        if (record.documentType !== CERTIFICATE) return setError('Ese código es de un anuncio, no de un certificado.');
        setFound({ ...record, documentId });
    };
    const search = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const csv = parseCsv(textOf(new FormData(event.currentTarget), 'csv'));
        setFound(null);
        setError(csv ? null : 'Ese código no está completo o tiene algún carácter que no se usa. Revísalo.');
        if (!csv) return;
        setBusy(true);
        // Del código solo sale su identificador, que ya es público en la red.
        await read(documentIdOf(csv)).catch(() => setError('El registro no responde. Prueba dentro de un rato.'));
        setBusy(false);
    };

    return (
        <>
            <PageHeader
                title="Certificados"
                text="Busca uno con su código para ver su estado o revocarlo. Aquí no se ve de quién es."
            />
            <form onSubmit={search} className="mt-6 flex max-w-[620px] flex-col gap-3.5">
                <Field
                    code
                    label="Código de verificación"
                    name="csv"
                    maxLength={60}
                    hint="Está al pie del certificado: 28 letras y números."
                />
                {error && <Alert>{error}</Alert>}
                <div>
                    <Button type="submit" variant="primary" disabled={busy} className="w-full sm:w-auto">
                        {busy ? 'Buscando…' : 'Buscar'}
                    </Button>
                </div>
            </form>

            {found && (
                <section
                    aria-live="polite"
                    className="mt-7 max-w-[620px] overflow-hidden rounded-[14px] border border-line"
                >
                    <div className="flex items-center justify-between gap-3 border-b border-line bg-surface px-[18px] py-4">
                        <h2 className="font-semibold">Certificado</h2>
                        <Pill tone={STATUS[found.status].tone}>{STATUS[found.status].label}</Pill>
                    </div>
                    <dl className="divide-y divide-line-soft px-[18px] py-1 text-sm">
                        <Row
                            label="Emitido por"
                            value={
                                registry.organisms.find(({ code }) => code === found.organism)?.name ?? found.organism
                            }
                        />
                        <Row label="Emitido el" value={dayOf(found.registeredAt)} />
                        {/* Caduca al empezar un día: el último que vale es el anterior. */}
                        <Row label="Válido hasta" value={dayOf(found.expiresAt - 1n)} />
                        {found.revokedAt > 0n && <Row label="Revocado el" value={dayOf(found.revokedAt)} />}
                    </dl>
                    {found.status === 'active' && (
                        <div className="px-[18px] pt-1.5 pb-[18px]">
                            <Button onClick={() => setRevoking(true)} className="w-full text-danger! sm:w-auto">
                                Revocar certificado
                            </Button>
                        </div>
                    )}
                </section>
            )}

            {found && (
                <ActionDialog
                    open={revoking}
                    onClose={() => setRevoking(false)}
                    title="¿Revocar este certificado?"
                    action="Revocar"
                    danger
                    onSubmit={async () => {
                        await send(`/certificates/${found.documentId}/revocation`);
                        // Ya está revocado: si no se puede volver a leer, basta con quitarlo de la pantalla.
                        await read(found.documentId).catch(() => setFound(null));
                    }}
                >
                    <p>
                        Dejará de ser válido ahora mismo para cualquiera que lo compruebe.{' '}
                        <strong className="font-semibold">No se puede deshacer:</strong> la persona tendrá que pedir
                        otro.
                    </p>
                </ActionDialog>
            )}
        </>
    );
}

const Row = ({ label, value }: { label: string; value: string }) => (
    <div className="flex flex-wrap gap-x-4 gap-y-0.5 py-[11px]">
        <dt className="w-[130px] text-ink-mute">{label}</dt>
        <dd>{value}</dd>
    </div>
);
