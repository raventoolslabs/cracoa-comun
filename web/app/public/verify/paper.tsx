import { formatCsv, verificationQr } from '@comun/core/csv';
import type { PrintedAnnouncement } from '@comun/core/trust';
import { groups, longDay } from '../../../lib/format';

/** El contenido leído del PDF comprobado, con su aspecto. Es papel: se queda claro también en el modo oscuro. */
export function Paper({ announcement, csv }: { announcement: PrintedAnnouncement; csv: string }) {
    const { number, publishedOn, title, body, fingerprints, publicUrl } = announcement;
    const modules = verificationQr(publicUrl, csv);
    const path = modules.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join('');

    return (
        <article
            aria-label="Documento del anuncio"
            className="paper rounded-md border border-line bg-canvas px-[18px] py-[22px] text-ink shadow-sm sm:px-10 sm:py-9"
        >
            <div className="rounded border border-warning px-2 py-1.5 text-center text-[13px] font-semibold text-warning">
                PRUEBA, SIN VALIDEZ LEGAL
            </div>
            <div className="mt-[22px] flex justify-between gap-3 border-b-2 border-ink pb-3 text-sm">
                <strong className="font-semibold">Boletín Común (simulado)</strong>
                <span className="whitespace-nowrap">N.º {number}</span>
            </div>
            <h2 className="mt-[22px] text-xl leading-[1.2] font-semibold sm:text-2xl">{title}</h2>
            <p className="mt-1.5 text-sm text-ink-mute">{longDay(publishedOn)}</p>
            <p className="mt-[18px] text-[15px] leading-[1.65] text-ink-soft">{body}</p>
            {fingerprints.map(({ label, value }) => (
                <div key={value} className="mt-5">
                    <h3 className="text-sm font-semibold">{label}</h3>
                    <p className="mt-1.5 font-mono text-[13px] leading-[1.7]">{groups(value)}</p>
                </div>
            ))}
            <div className="mt-7 flex items-center gap-4 border-t border-line pt-4">
                <svg
                    role="img"
                    aria-label="Código QR del anuncio"
                    viewBox={`0 0 ${modules.length} ${modules.length}`}
                    shapeRendering="crispEdges"
                    className="w-[92px] flex-none fill-ink"
                >
                    <path d={path} />
                </svg>
                <div className="min-w-0 text-[13px] leading-[1.55] text-ink-mute">
                    Código de verificación
                    <br />
                    <span className="font-mono break-words text-ink">{formatCsv(csv)}</span>
                    <br />
                    Compruébalo en {new URL(publicUrl).host}
                </div>
            </div>
        </article>
    );
}
