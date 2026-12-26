'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button, Field, Pill } from '@comun/ui/components';
import { type Organism, send } from '../../lib/admin';
import { day, shortName } from '../../lib/format';
import { ActionDialog, Named, PageHeader, Table, textOf } from './pieces';
import { useRegistry } from './registry-context';

const COLUMNS = [
    { title: 'Organismo', width: 'w-[34%]' },
    { title: 'Certificado por', width: 'w-[23%]' },
    { title: 'Clave actual', label: 'Clave:', width: 'w-[19%]' },
    { title: 'Documentos', label: 'Documentos:', width: 'w-[11%]' },
    { title: 'Estado', width: 'w-[13%]' },
];

const ROLES = [
    { value: 'issuer', label: 'Emite certificados' },
    { value: 'timestamper', label: 'Pone la fecha a las firmas' },
];

const keyState = ({ keys }: Organism): string => {
    const { closure, validFrom, validUntil } = keys.at(-1)!;
    if (!validUntil) return `Desde el ${day(validFrom)}`;
    return `${closure === 'revoked' ? 'Revocada' : 'Cerrada'} el ${day(validUntil)}`;
};

export default function OrganismsPage() {
    const { registry } = useRegistry();
    const [adding, setAdding] = useState(false);
    const nameOf = (code: string) => shortName(registry.authorities.find((entry) => entry.code === code)?.name ?? code);
    const certifiers = registry.authorities.filter(({ canCertify }) => canCertify);

    return (
        <>
            <PageHeader title="Organismos">
                <Button variant="primary" onClick={() => setAdding(true)} disabled={certifiers.length === 0}>
                    Añadir organismo
                </Button>
            </PageHeader>

            <Table
                columns={COLUMNS}
                rows={registry.organisms.map((organism) => ({
                    key: organism.code,
                    cells: [
                        <Named
                            key="name"
                            name={
                                <Link href={`/organisms/${organism.code}`} className="hover:text-brand">
                                    {organism.name}
                                </Link>
                            }
                            detail={organism.code}
                        />,
                        nameOf(organism.authority),
                        <span key="key" className="max-md:lowercase">
                            {keyState(organism)}
                        </span>,
                        organism.documents,
                        organism.removedAt ? (
                            <Pill tone="danger">De baja</Pill>
                        ) : organism.keys.at(-1)!.validUntil ? (
                            <Pill tone="danger">Sin clave válida</Pill>
                        ) : (
                            <Pill tone="brand">En vigor</Pill>
                        ),
                    ],
                }))}
            />

            <ActionDialog
                open={adding}
                onClose={() => setAdding(false)}
                title="Añadir organismo"
                action="Añadir"
                onSubmit={(form) =>
                    send('/organisms', {
                        name: textOf(form, 'name'),
                        code: textOf(form, 'code').toUpperCase(),
                        role: textOf(form, 'role'),
                        authority: textOf(form, 'authority'),
                    })
                }
            >
                <Field label="Nombre" name="name" required maxLength={120} hint="Acabado en «(simulado)»." />
                <Field label="Código" name="code" required minLength={9} maxLength={9} autoComplete="off" />
                <Field label="Qué hace" name="role" required options={ROLES} />
                <Field
                    label="Lo certifica"
                    name="authority"
                    required
                    options={certifiers.map(({ code, name }) => ({ value: code, label: shortName(name) }))}
                />
                <p>Se crea su clave y podrá hacerlo desde ese momento.</p>
            </ActionDialog>
        </>
    );
}
