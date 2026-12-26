'use client';

import { useState } from 'react';
import { Button, Field, Modal, ModalFooter, Pill } from '@comun/ui/components';
import { type Authority, type Proposal, send } from '../../../lib/admin';
import { day, groups, withArticle } from '../../../lib/format';
import { ActionDialog, ACTIONS, Named, PageHeader, Table, textOf } from '../pieces';
import { useRegistry } from '../registry-context';

const COLUMNS = [
    { title: 'Entidad', width: 'w-[36%]' },
    { title: 'Aceptada desde', label: 'Aceptada el', width: 'w-[18%]' },
    { title: 'Organismos', label: 'Organismos:', width: 'w-[14%]' },
    { title: 'Estado', width: 'w-[14%]' },
    { title: ACTIONS, width: 'w-[18%]' },
];

const CHANGES = {
    accept: {
        noun: 'Alta de',
        sign: 'Firmar el alta',
        effect: 'se añade a la lista y se publica un anuncio en el boletín.',
    },
    'set-key': {
        noun: 'Cambio de clave de',
        sign: 'Firmar el cambio de clave',
        effect: 'su clave anterior se cierra y se publica un anuncio en el boletín.',
    },
    'revoke-key': {
        noun: 'Revocación de la clave de',
        sign: 'Firmar la revocación',
        effect: 'su clave deja de ser de fiar y se publica un anuncio en el boletín.',
    },
    remove: {
        noun: 'Baja de',
        sign: 'Firmar la baja',
        effect: 'los organismos que certifica no podrán emitir más documentos y se publica un anuncio en el boletín.',
    },
};

const authorship = ({ proposedBy, proposedAt }: Proposal): string =>
    proposedBy && proposedAt
        ? `La propuesta es de ${proposedBy}, del ${day(proposedAt)}.`
        : 'No consta quién la propuso, así que solo se puede rechazar.';

const certificateOf = async (form: FormData): Promise<string> => (form.get('certificate') as File).text();

type Dialog =
    { type: 'propose' } | { type: 'change'; authority: Authority } | { type: 'sign' | 'reject'; proposal: Proposal };

export default function AuthoritiesPage() {
    const { registry } = useRegistry();
    const [dialog, setDialog] = useState<Dialog | null>(null);
    const close = () => setDialog(null);

    return (
        <>
            <PageHeader title="Entidades certificadoras">
                <Button variant="primary" onClick={() => setDialog({ type: 'propose' })}>
                    Proponer entidad
                </Button>
            </PageHeader>

            {registry.proposals.map((proposal) => (
                <section
                    key={proposal.id}
                    className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-[14px] border border-warning/25 bg-warning/10 p-4 sm:p-5"
                >
                    <div className="min-w-0 flex-[1_1_260px] sm:flex-[1_1_420px]">
                        <div className="text-[13px] font-semibold text-warning">Falta la segunda firma</div>
                        <h2 className="mt-1 text-[17px] font-semibold">
                            {CHANGES[proposal.type].noun} {withArticle(proposal.name)}
                        </h2>
                        <p className="mt-1 text-sm leading-relaxed text-ink-soft">
                            {authorship(proposal)}{' '}
                            {proposal.proposedBy && `Al confirmarla, ${CHANGES[proposal.type].effect}`}
                        </p>
                    </div>
                    <div className="flex gap-2.5 max-sm:w-full max-sm:*:flex-1">
                        <Button onClick={() => setDialog({ type: 'reject', proposal })}>Rechazar</Button>
                        {proposal.proposedBy && (
                            <Button variant="primary" onClick={() => setDialog({ type: 'sign', proposal })}>
                                Revisar y firmar
                            </Button>
                        )}
                    </div>
                </section>
            ))}

            <Table
                columns={COLUMNS}
                rows={registry.authorities.map((authority) => ({
                    key: authority.code,
                    cells: [
                        <Named key="name" name={authority.name} detail={authority.code} />,
                        day(authority.acceptedAt),
                        authority.organisms,
                        authority.removedAt ? (
                            <Pill tone="danger">De baja</Pill>
                        ) : authority.keys.at(-1)!.validUntil ? (
                            <Pill tone="danger">Sin clave válida</Pill>
                        ) : (
                            <Pill tone="brand">Aceptada</Pill>
                        ),
                        !authority.removedAt && (
                            <Button
                                className="max-md:mt-1"
                                aria-label={`Proponer un cambio en ${withArticle(authority.name)}`}
                                onClick={() => setDialog({ type: 'change', authority })}
                            >
                                Proponer cambio
                            </Button>
                        ),
                    ],
                }))}
            />
            <p className="mt-4 text-sm leading-relaxed text-ink-mute">
                Cada cambio en esta lista necesita la firma de dos personas distintas.
            </p>

            <ActionDialog
                open={dialog?.type === 'propose'}
                onClose={close}
                title="Proponer entidad certificadora"
                action="Firmar y proponer"
                onSubmit={async (form) =>
                    send('/proposals', {
                        type: 'accept',
                        name: textOf(form, 'name'),
                        code: textOf(form, 'code').toUpperCase(),
                        certificate: await certificateOf(form),
                    })
                }
            >
                <Field label="Nombre" name="name" required maxLength={120} hint="Acabado en «(simulada)»." />
                <Field label="Código" name="code" required minLength={9} maxLength={9} autoComplete="off" />
                <CertificateField label="Certificado" hint="El archivo con su clave pública." />
                <p>Hará falta la firma de otra persona para añadirla.</p>
            </ActionDialog>

            {dialog?.type === 'change' && <ChangeDialog authority={dialog.authority} onClose={close} />}
            {dialog?.type === 'sign' && <SignDialog proposal={dialog.proposal} onClose={close} />}

            <ActionDialog
                open={dialog?.type === 'reject'}
                onClose={close}
                title="Rechazar la propuesta"
                action="Rechazar"
                danger
                onSubmit={async () => {
                    if (dialog?.type === 'reject') await send(`/proposals/${dialog.proposal.id}/reject`);
                }}
            >
                <p>La lista se queda como está. Si hace falta el cambio, habrá que proponerlo otra vez.</p>
            </ActionDialog>
        </>
    );
}

const CertificateField = ({ label, hint }: { label: string; hint?: string }) => (
    <Field label={label} name="certificate" type="file" accept=".pem,.crt" required hint={hint} />
);

function ChangeDialog({ authority, onClose }: { authority: Authority; onClose: () => void }) {
    const [change, setChange] = useState<'set-key' | 'remove'>('set-key');
    const { code, name, organisms, essential } = authority;

    return (
        <ActionDialog
            open
            onClose={onClose}
            title="Proponer un cambio"
            action="Firmar y proponer"
            onSubmit={async (form) =>
                send(
                    '/proposals',
                    change === 'set-key'
                        ? { type: change, code, certificate: await certificateOf(form) }
                        : { type: change, code },
                )
            }
        >
            <fieldset className="flex flex-col gap-2.5">
                <legend className="mb-2.5">{name}</legend>
                <Option
                    checked={change === 'set-key'}
                    onSelect={() => setChange('set-key')}
                    title="Cambiar su clave"
                    text="La anterior se cierra, sin borrarse."
                />
                <Option
                    checked={change === 'remove'}
                    onSelect={() => setChange('remove')}
                    disabled={essential}
                    title="Retirarla de la lista"
                    text={
                        essential
                            ? 'No se puede: certifica al registrador o al boletín.'
                            : organisms > 0
                              ? `No podrá certificar más organismos, y los ${organisms} que certifica dejarán de emitir.`
                              : 'No podrá certificar más organismos.'
                    }
                />
            </fieldset>
            {change === 'set-key' && <CertificateField label="Certificado nuevo" />}
        </ActionDialog>
    );
}

const Option = ({
    title,
    text,
    onSelect,
    ...input
}: { title: string; text: string; onSelect: () => void } & React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="flex items-start gap-2.5 has-disabled:opacity-60">
        <input type="radio" name="change" className="mt-1 accent-brand" onChange={onSelect} {...input} />
        <span>
            <span className="font-medium text-ink">{title}</span>
            <br />
            {text}
        </span>
    </label>
);

function SignDialog({ proposal, onClose }: { proposal: Proposal; onClose: () => void }) {
    const { id, type, code, name, fingerprint, mine } = proposal;

    if (mine) {
        return (
            <Modal open onClose={onClose} title="Falta otra persona">
                <div className="px-6 pt-[22px]">
                    <h2 className="text-lg font-semibold">Falta otra persona</h2>
                    <p className="mt-3 text-sm leading-relaxed text-ink-soft">
                        Esta propuesta es tuya, así que no puedes firmarla también. Pídeselo a otro administrador de tu
                        organización.
                    </p>
                </div>
                <ModalFooter>
                    <Button variant="primary" onClick={onClose}>
                        Entendido
                    </Button>
                </ModalFooter>
            </Modal>
        );
    }

    return (
        <ActionDialog
            open
            onClose={onClose}
            title={CHANGES[type].sign}
            action="Firmar y publicar"
            onSubmit={() => send(`/proposals/${id}/confirm`)}
        >
            <p>
                {name}, {code}. {authorship(proposal)}
            </p>
            {fingerprint && (
                <>
                    <div>
                        Huella de su clave
                        <p className="mt-1 font-mono text-[13px] leading-[1.7]">{groups(fingerprint)}</p>
                    </div>
                    <p>Compara la huella con la que te haya dado la entidad por otro medio.</p>
                </>
            )}
            <p>Al firmar, {CHANGES[type].effect}</p>
        </ActionDialog>
    );
}
