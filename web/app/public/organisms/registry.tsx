'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { acceptedAuthorityKey, keyAt, type RegisteredKey, trustedOrganismKey } from '@comun/core/trust';
import { fingerprintOf, readCertificate } from '@comun/core/x509';
import { Alert, Icon, Pill } from '@comun/ui/components';
import { hexToBytes } from 'viem';
import { dayOf, groups, shortName } from '../../../lib/format';
import { type Organism, readRegistry } from '../../../lib/registry';

type Loaded = Awaited<ReturnType<typeof readRegistry>>;
type Key = RegisteredKey & { closure: number };

const REPLACED = 1;
const REVOKED = 2;
// Tipos documentales del ENI.
const TYPES = [
    { bit: 8n, name: 'anuncios' },
    { bit: 11n, name: 'certificados' },
];

const typesOf = ({ documentTypes }: Organism): string => {
    const known = TYPES.filter(({ bit }) => documentTypes & (1n << bit)).map(({ name }) => name);
    return known.join(' y ') || 'documentos';
};
const isTimestamper = ({ keys }: Organism): boolean =>
    keys.length > 0 && readCertificate(hexToBytes(keys.at(-1)!.certificate))?.isTimestamper === true;
const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);

export function Registry() {
    const [registry, setRegistry] = useState<Loaded | 'error' | null>(null);
    useEffect(() => {
        readRegistry().then(setRegistry, () => setRegistry('error'));
    }, []);

    if (!registry) {
        return (
            <p role="status" className="mt-10 text-sm text-ink-mute">
                Consultando el registro…
            </p>
        );
    }
    if (registry === 'error') {
        return (
            <div className="mt-10">
                <Alert>La red del registro no responde ahora. Prueba dentro de un rato.</Alert>
            </div>
        );
    }

    const { registrar, authorities } = registry;
    const organisms = registry.organisms.filter(({ code }) => code !== registrar.code);
    const timestampers = organisms.filter(isTimestamper);
    const now = BigInt(Math.floor(Date.now() / 1000));
    const authorityOf = ({ authority }: Organism) => authorities.find(({ code }) => code === textOf(authority));

    return (
        <>
            <Section title="Organismos que emiten">
                {organisms
                    .filter((organism) => !isTimestamper(organism))
                    .map((organism) => {
                        const authority = authorityOf(organism);
                        const { code, name, keys, addedAt, removedAt } = organism;
                        const types = typesOf(organism);
                        const verb = types === 'anuncios' ? ['publica', 'publicó'] : ['emite', 'emitió'];
                        const canIssue =
                            authority?.removedAt === 0n && trustedOrganismKey(organism, authority, registrar, now);
                        return (
                            <Row
                                key={code}
                                name={name}
                                detail={
                                    removedAt
                                        ? `${code} · ${verb[1]} ${types} hasta el ${dayOf(removedAt)}`
                                        : `${code} · ${verb[0]} ${types} desde el ${dayOf(addedAt)}`
                                }
                                state={removedAt ? 'De baja' : canIssue ? null : 'No puede emitir'}
                                keys={keys}
                            >
                                <div className="grid gap-3.5 sm:grid-cols-2">
                                    <Field label="Certificado por">{authority ? shortName(authority.name) : '—'}</Field>
                                    <Field label="Puede emitir">{capitalize(types)}</Field>
                                </div>
                            </Row>
                        );
                    })}
            </Section>

            {timestampers.length > 0 && (
                <Section title="Servicio de fecha" text="Dice a qué hora se firmó un documento, sin verlo.">
                    {timestampers.map((organism) => {
                        const authority = authorityOf(organism);
                        const { code, name, keys, addedAt, removedAt } = organism;
                        const trusted =
                            authority?.removedAt === 0n && trustedOrganismKey(organism, authority, registrar, now);
                        return (
                            <Row
                                key={code}
                                name={name}
                                detail={
                                    removedAt
                                        ? `${code} · puso la fecha a las firmas hasta el ${dayOf(removedAt)}`
                                        : `${code} · pone la fecha a las firmas desde el ${dayOf(addedAt)}`
                                }
                                state={removedAt ? 'De baja' : trusted ? null : 'Sin clave válida'}
                                keys={keys}
                            >
                                <Field label="Certificado por">{authority ? shortName(authority.name) : '—'}</Field>
                            </Row>
                        );
                    })}
                </Section>
            )}

            <Section
                title="Entidades certificadoras"
                text="Certifican a los organismos. El registrador decide cuáles se aceptan."
            >
                {authorities.map((authority) => {
                    const { code, name, keys, acceptedAt, removedAt } = authority;
                    return (
                        <Row
                            key={code}
                            name={name}
                            detail={
                                removedAt
                                    ? `${code} · retirada el ${dayOf(removedAt)}`
                                    : `${code} · aceptada desde el ${dayOf(acceptedAt)}`
                            }
                            state={
                                removedAt
                                    ? 'De baja'
                                    : acceptedAuthorityKey(authority, registrar, now)
                                      ? null
                                      : 'Sin clave válida'
                            }
                            keys={keys}
                        />
                    );
                })}
            </Section>

            <Section title="Registrador">
                <Row
                    name={registrar.name}
                    detail={`${registrar.code} · desde el ${dayOf(registrar.addedAt)}`}
                    state={keyAt(registrar.keys, now) ? null : 'Sin clave válida'}
                    keys={registrar.keys}
                />
            </Section>

            <p className="mt-7 text-sm leading-relaxed text-ink-mute">
                Compara estas huellas con las que publica{' '}
                <Link href="/public/bulletin" className="text-brand underline hover:text-brand-deep">
                    el boletín
                </Link>
                : si no son iguales, no te fíes.
            </p>
        </>
    );
}

const textOf = (code: `0x${string}`) => new TextDecoder().decode(hexToBytes(code));

const Section = ({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) => (
    <section className="mt-9 sm:mt-12">
        <h2 className="text-xl font-semibold">{title}</h2>
        {text && <p className="mt-1.5 text-sm leading-relaxed text-ink-mute">{text}</p>}
        <div className="mt-3.5 divide-y divide-line-soft border-y border-line-soft">{children}</div>
    </section>
);

const Field = ({ label, children }: { label: string; children: string }) => (
    <div className="text-sm leading-normal">
        <span className="text-ink-mute">{label}</span>
        <br />
        {children}
    </div>
);

function Row({
    name,
    detail,
    state,
    keys,
    children,
}: {
    name: string;
    detail: string;
    state: string | null;
    keys: readonly Key[];
    children?: React.ReactNode;
}) {
    // La última es la actual; se enseñan de la más nueva a la más antigua.
    const ordered = keys.toReversed();

    return (
        <details className="group">
            <summary className="flex cursor-pointer list-none items-center gap-3 py-4 [&::-webkit-details-marker]:hidden">
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                        <strong className="font-semibold">{name}</strong>
                        {state && <Pill tone="danger">{state}</Pill>}
                    </div>
                    <div className="mt-0.5 text-sm leading-normal text-ink-mute">{detail}</div>
                </div>
                <span className="text-ink-mute group-open:rotate-180">
                    <Icon name="down" />
                </span>
            </summary>
            <div className="mb-5 flex flex-col gap-[18px] rounded-xl bg-surface p-4 sm:p-5">
                {children}
                {ordered.map((key, index) => (
                    <KeyEntry key={index} entry={key} />
                ))}
                {keys.some(({ closure }) => closure === REPLACED) && (
                    <p className="text-sm leading-relaxed text-ink-mute">
                        Los documentos firmados con una clave anterior se siguen comprobando.
                    </p>
                )}
            </div>
        </details>
    );
}

function KeyEntry({ entry }: { entry: Key }) {
    const { certificate, validFrom, validUntil, closure } = entry;
    const info = readCertificate(hexToBytes(certificate));
    const [title, period] = !validUntil
        ? ['Huella de su clave actual', `desde el ${dayOf(validFrom)}`]
        : closure === REVOKED
          ? ['Clave revocada', `no es de fiar desde el ${dayOf(validUntil)}`]
          : ['Clave anterior', `del ${dayOf(validFrom)} al ${dayOf(validUntil)}`];

    return (
        <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm">
                <strong className="font-semibold">{title}</strong>
                <span className="text-ink-mute">{period}</span>
            </div>
            <p className="mt-1 font-mono text-[13px] leading-[1.7] text-ink-soft">
                {info ? groups(fingerprintOf(info.publicKey)) : 'El certificado no se puede leer.'}
            </p>
        </div>
    );
}
