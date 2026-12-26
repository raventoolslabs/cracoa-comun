import { formatCsv, verificationQr } from '@comun/core/csv';
import type { Credential } from '@comun/core/issuance';
import { Button, ButtonLink, Heading, Modal, ModalFooter } from '@comun/ui/components';
import { useState } from 'react';
import { PUBLIC_URL } from '../config.js';
import { removeCertificate } from '../storage.js';
import { dayOf, lastDayOf, Screen, StatusPill, valueOf } from './pieces.js';

export function Detail({ certificate, onBack }: { certificate: Credential; onBack: () => void }) {
    const { csv, organism, pdf } = certificate;
    const [copied, setCopied] = useState(false);
    const [removing, setRemoving] = useState(false);
    const municipality = valueOf(certificate, 'municipality');

    const copy = async () => {
        await navigator.clipboard.writeText(formatCsv(csv));
        setCopied(true);
    };
    const data = [
        ['Nombre', valueOf(certificate, 'name')],
        ['Municipio', municipality],
        ['Domicilio', valueOf(certificate, 'address')],
        ['En el padrón desde', dayOf(valueOf(certificate, 'registered_since'))],
        ['Personas en el domicilio', valueOf(certificate, 'household')],
        ['Lo emite', organism.name],
    ];

    return (
        <Screen title="Certificado" onBack={onBack}>
            <div className="flex items-center justify-between gap-2">
                <Heading className="text-[19px] leading-tight">{`Empadronamiento en ${municipality}`}</Heading>
                <StatusPill certificate={certificate} />
            </div>
            <p className="mt-1 mb-4 text-[13px] text-ink-mute">Hasta el {lastDayOf(certificate)}</p>

            <div className="rounded-[14px] border border-line bg-surface p-4 text-center">
                <Qr csv={csv} />
                <p className="mt-3 mb-0.5 text-[13px] text-ink-mute">Código de verificación</p>
                <p className="mx-auto max-w-[180px] font-mono text-sm leading-normal">{formatCsv(csv)}</p>
            </div>
            <div className="mt-3 flex gap-2.5 *:h-11 *:flex-1 *:px-2">
                <Button variant="primary" onClick={copy}>
                    <span aria-live="polite">{copied ? 'Copiado' : 'Copiar código'}</span>
                </Button>
                <ButtonLink href={`data:application/pdf;base64,${pdf}`} download="empadronamiento.pdf">
                    Descargar PDF
                </ButtonLink>
            </div>
            <p className="mt-3.5 mb-[18px] text-[13.5px] leading-relaxed text-ink-soft">
                Con este código y tu DNI o NIE, cualquiera podrá comprobar que tu empadronamiento en {municipality} es
                cierto. <strong className="font-semibold">No verá tu domicilio ni ningún otro dato.</strong>
            </p>

            <h2 className="mb-2 text-[15px] font-semibold">Tus datos</h2>
            <dl className="divide-y divide-line-soft border-y border-line-soft">
                {data.map(([label, value]) => (
                    <div key={label} className="py-2">
                        <dt className="text-[13px] text-ink-mute">{label}</dt>
                        <dd className="text-[14.5px] leading-normal">{value}</dd>
                    </div>
                ))}
            </dl>
            <Button onClick={() => setRemoving(true)} className="mt-3 h-11 w-full text-danger!">
                Quitar de la cartera
            </Button>

            <Modal open={removing} onClose={() => setRemoving(false)} title="Quitar de la cartera">
                <div className="px-6 pt-[22px]">
                    <h2 className="text-lg font-semibold">¿Quitar este certificado?</h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                        No se puede recuperar. Si lo necesitas, tendrás que pedir otro.
                    </p>
                </div>
                <ModalFooter>
                    <Button onClick={() => setRemoving(false)}>Cancelar</Button>
                    <Button variant="danger" onClick={() => removeCertificate(csv)}>
                        Quitar
                    </Button>
                </ModalFooter>
            </Modal>
        </Screen>
    );
}

/** Negro sobre blanco también en el modo oscuro: si no, muchas cámaras no lo leen. */
function Qr({ csv }: { csv: string }) {
    const modules = verificationQr(PUBLIC_URL, csv);
    const path = modules
        .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
        .join('');

    return (
        <span className="inline-block rounded-[10px] bg-white p-3 text-black">
            <svg
                role="img"
                aria-label="Código QR para comprobar el certificado"
                viewBox={`0 0 ${modules.length} ${modules.length}`}
                shapeRendering="crispEdges"
                className="block size-[172px]"
            >
                <path d={path} fill="currentColor" />
            </svg>
        </span>
    );
}
