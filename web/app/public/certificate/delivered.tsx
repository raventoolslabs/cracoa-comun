import { useState } from 'react';
import { formatCsv, verificationQr } from '@comun/core/csv';
import type { Delivery } from '@comun/core/issuance';
import { Badge, Button, Heading } from '@comun/ui/components';
import { longDay } from '../../../lib/format';

export const download = ({ pdf }: Delivery) => {
    const link = document.createElement('a');
    link.href = `data:application/pdf;base64,${pdf}`;
    link.download = 'empadronamiento.pdf';
    link.click();
};

/** El certificado, que ya se ha descargado: esta página es la única que lo tiene, y al cerrarla se pierde. */
export function Delivered({ delivery, onAnother }: { delivery: Delivery; onAnother: () => void }) {
    const { csv, expires_at } = delivery;
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        await navigator.clipboard.writeText(formatCsv(csv));
        setCopied(true);
    };

    return (
        <>
            <div className="flex items-start gap-4 sm:items-center">
                <Badge tone="brand" icon="check" />
                <Heading className="text-[28px] leading-[1.12] sm:text-4xl">Tu certificado está descargado</Heading>
            </div>
            <p className="mt-3.5 max-w-[620px] text-base leading-relaxed text-ink-soft sm:text-[17px]">
                Es el archivo <strong className="font-semibold">empadronamiento.pdf</strong>. Guárdalo: nadie más tiene
                una copia. Si lo pierdes, pide otro.
            </p>

            <div className="mt-6 flex flex-col items-center gap-4 rounded-[14px] border border-line bg-surface p-[18px] sm:flex-row sm:gap-[26px] sm:p-[22px]">
                <Qr csv={csv} />
                <div className="w-full min-w-0 text-center sm:flex-1 sm:text-left">
                    <p className="text-[13px] text-ink-mute">Código de verificación</p>
                    <p className="mt-0.5 mb-4 max-w-[200px] font-mono text-[15px] leading-normal max-sm:mx-auto">
                        {formatCsv(csv)}
                    </p>
                    <div className="flex flex-wrap gap-2.5 *:h-11 max-sm:*:flex-1 max-sm:*:px-2">
                        <Button variant="primary" onClick={copy}>
                            <span aria-live="polite">{copied ? 'Copiado' : 'Copiar código'}</span>
                        </Button>
                        <Button onClick={() => download(delivery)}>Descargar otra vez</Button>
                    </div>
                </div>
            </div>

            <div className="mt-9 max-w-[620px] border-t border-line-soft pt-5 sm:mt-11">
                <h2 className="font-semibold tracking-tight">Qué podrán comprobar</h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-mute">
                    Con este código y tu DNI o NIE, cualquiera puede comprobar que estás en el padrón de Madrid y si
                    llevas más de 3 años. No verá tu domicilio ni ningún otro dato. Funcionará dentro de un minuto y
                    {/* Caduca al empezar un día: el último que vale es el anterior. */} hasta el{' '}
                    {longDay(new Date(expires_at * 1000 - 1))}.
                </p>
            </div>
            <Button onClick={onAnother} className="mt-6 h-11 w-full sm:w-auto">
                Pedir otro
            </Button>
        </>
    );
}

/** Negro sobre blanco también en el modo oscuro: si no, muchas cámaras no lo leen. */
function Qr({ csv }: { csv: string }) {
    // La cartera solo actúa en el dominio público: es el de esta página.
    const modules = verificationQr(window.location.origin, csv);
    const path = modules.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('');

    return (
        <span className="rounded-[10px] bg-white p-3 text-black">
            <svg
                role="img"
                aria-label="Código QR para comprobar el certificado"
                viewBox={`0 0 ${modules.length} ${modules.length}`}
                shapeRendering="crispEdges"
                className="block size-[172px] sm:size-[148px]"
            >
                <path d={path} fill="currentColor" />
            </svg>
        </span>
    );
}
