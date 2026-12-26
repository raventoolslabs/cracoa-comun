'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Alert, Button, Field, Pill } from '@comun/ui/components';
import { type Key, remove, send } from '../../../../lib/admin';
import { day, groups, shortName } from '../../../../lib/format';
import { ActionDialog, PageHeader, textOf } from '../../pieces';
import { useRegistry } from '../../registry-context';

const TYPES: Record<number, string> = { 8: 'Anuncios', 11: 'Certificados' };

const isoDay = (date: string | Date): string => new Date(date).toLocaleDateString('sv', { timeZone: 'Europe/Madrid' });

const period = ({ closure, validFrom, validUntil }: Key): string => {
    if (!validUntil) return `desde el ${day(validFrom)}`;
    if (closure === 'revoked') return `no es de fiar desde el ${day(validUntil)}`;
    return `del ${day(validFrom)} al ${day(validUntil)}`;
};

export default function OrganismPage() {
    const { code } = useParams<{ code: string }>();
    const { registry } = useRegistry();
    const [dialog, setDialog] = useState<'change' | 'revoke' | 'remove' | null>(null);

    const back = (
        <Link href="/" className="mb-2 inline-block text-sm text-ink-mute hover:text-ink">
            ← Organismos
        </Link>
    );
    const organism = registry.organisms.find((entry) => entry.code === code);
    if (!organism) {
        return (
            <>
                {back}
                <Alert>Ese organismo no está en el registro.</Alert>
            </>
        );
    }

    const { name, keys, removedAt, issues, timestamps, documents, essential } = organism;
    const authority = registry.authorities.find((entry) => entry.code === organism.authority);
    const current = keys.at(-1)!;
    const close = () => setDialog(null);
    const path = `/organisms/${code}`;

    return (
        <>
            <PageHeader title={name} back={back}>
                {!removedAt && !essential && <Button onClick={() => setDialog('remove')}>Dar de baja</Button>}
            </PageHeader>

            <dl className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(min(130px,100%),1fr))] gap-[18px] rounded-[14px] border border-line p-4 text-sm leading-normal sm:grid-cols-[repeat(auto-fit,minmax(200px,1fr))] sm:p-5">
                <Fact label="Código">{code}</Fact>
                <Fact label="Estado">
                    {removedAt ? `De baja el ${day(removedAt)}` : current.validUntil ? 'Sin clave válida' : 'En vigor'}
                </Fact>
                <Fact label="Certificado por">{shortName(authority?.name ?? organism.authority)}</Fact>
                {timestamps ? (
                    <Fact label="Qué hace">Pone la fecha a las firmas</Fact>
                ) : (
                    <>
                        <Fact label="Puede emitir">{issues.map((type) => TYPES[type]).join(' y ') || 'Nada'}</Fact>
                        <Fact label="Documentos">{documents}</Fact>
                    </>
                )}
            </dl>

            <section className="max-w-[784px]">
                <h2 className="mt-9 text-xl font-semibold">Claves</h2>
                <ul className="mt-3.5 divide-y divide-line-soft border-y border-line-soft">
                    {keys
                        .map((key, i) => (
                            <li key={i} className="flex flex-col gap-2.5 py-5">
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
                                    <strong className="text-[15px] font-semibold">Clave {i + 1}</strong>
                                    {!key.validUntil ? (
                                        <Pill tone="brand">Actual</Pill>
                                    ) : key.closure === 'revoked' ? (
                                        <Pill tone="danger">Revocada</Pill>
                                    ) : (
                                        <Pill>Cerrada</Pill>
                                    )}
                                    <span className="text-sm text-ink-mute">{period(key)}</span>
                                </div>
                                <p className="font-mono text-[13px] leading-[1.7] text-ink-soft">
                                    {key.fingerprint ? groups(key.fingerprint) : 'El certificado no se puede leer.'}
                                </p>
                                {key === current && !removedAt && (
                                    <div className="mt-1 flex flex-wrap gap-2.5">
                                        <Button onClick={() => setDialog('change')} disabled={!authority?.canCertify}>
                                            {key.validUntil ? 'Crear clave nueva' : 'Cambiar clave'}
                                        </Button>
                                        {!key.validUntil && (
                                            <Button variant="danger" onClick={() => setDialog('revoke')}>
                                                Revocar clave
                                            </Button>
                                        )}
                                    </div>
                                )}
                            </li>
                        ))
                        .toReversed()}
                </ul>
                <p className="mt-3.5 text-sm leading-relaxed text-ink-mute">
                    Las claves no se borran: hacen falta para comprobar los documentos antiguos.
                </p>
            </section>

            <ActionDialog
                open={dialog === 'change'}
                onClose={close}
                title={current.validUntil ? 'Crear una clave nueva' : 'Cambiar la clave'}
                action={current.validUntil ? 'Crear clave' : 'Cambiar clave'}
                onSubmit={() => send(`${path}/key`)}
            >
                <p>
                    {current.validUntil
                        ? `Con ella podrá volver a ${timestamps ? 'poner fechas' : 'emitir documentos'}. La revocada sigue revocada.`
                        : `Se crea una clave nueva y se cierra la actual. ${
                              timestamps
                                  ? 'Las firmas que ya tienen fecha se seguirán comprobando.'
                                  : 'Los documentos ya emitidos se seguirán comprobando.'
                          }`}
                </p>
            </ActionDialog>

            <ActionDialog
                open={dialog === 'revoke'}
                onClose={close}
                title="Revocar la clave"
                action="Revocar"
                danger
                onSubmit={(form) => send(`${path}/revocation`, { key: keys.length - 1, since: textOf(form, 'since') })}
            >
                <p>Úsalo si alguien ha podido copiarla. No se puede deshacer.</p>
                <Field
                    label="Fecha desde la que no es de fiar"
                    name="since"
                    type="date"
                    required
                    min={isoDay(current.validFrom)}
                    max={isoDay(new Date())}
                    defaultValue={isoDay(new Date())}
                    hint={
                        timestamps
                            ? 'Las firmas con fecha anterior siguen siendo válidas. Las posteriores se rechazarán.'
                            : 'Los documentos registrados antes siguen siendo válidos. Los posteriores se rechazarán.'
                    }
                />
            </ActionDialog>

            <ActionDialog
                open={dialog === 'remove'}
                onClose={close}
                title="Dar de baja"
                action="Dar de baja"
                danger
                onSubmit={() => remove(path)}
            >
                <p>
                    {shortName(name)}{' '}
                    {timestamps
                        ? 'no podrá poner la fecha a más firmas. Las que ya la tienen se seguirán comprobando.'
                        : 'no podrá emitir más documentos. Los ya emitidos se seguirán comprobando.'}{' '}
                    No se puede deshacer.
                </p>
            </ActionDialog>
        </>
    );
}

const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div>
        <dt className="text-ink-mute">{label}</dt>
        <dd>{children}</dd>
    </div>
);
