import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Alert, Icon, Pill } from '@comun/ui/components';
import { day } from '../../../lib/format';

export const metadata: Metadata = { title: 'Boletín · Cracoa Común' };

interface Announcement {
    csv: string;
    number: string;
    publishedOn: string;
    title: string;
    summary: string;
    anchoredAt: string | null;
}

// En el servidor, sin pasar por el proxy: la página se lee también sin JavaScript.
const load = async (): Promise<Announcement[] | null> => {
    try {
        const res = await fetch(`${process.env.API_URL || 'http://localhost:6303'}/api/public/announcements`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(10_000),
        });
        return res.ok ? ((await res.json()) as { announcements: Announcement[] }).announcements : null;
    } catch {
        return null;
    }
};

export default async function BulletinPage() {
    await connection();
    const announcements = await load();

    return (
        <>
            <h1 className="text-[30px] leading-[1.12] font-semibold text-balance sm:text-[38px]">Boletín</h1>
            <p className="mt-3.5 max-w-[620px] text-base leading-relaxed text-ink-soft sm:text-[17px]">
                Cada alta, baja o cambio de clave de una entidad certificadora se anuncia aquí. Es un boletín simulado,
                y puedes leerlo aunque la red del registro no responda.
            </p>

            <div className="mt-7 sm:mt-10">
                {!announcements && <Alert>El boletín no está disponible ahora. Prueba dentro de un rato.</Alert>}
                {announcements?.length === 0 && <p className="text-sm text-ink-mute">Todavía no hay ningún anuncio.</p>}
                {announcements && announcements.length > 0 && (
                    <ol className="divide-y divide-line-soft border-y border-line-soft">
                        {announcements.map(({ csv, number, publishedOn, title, summary, anchoredAt }) => (
                            <li key={csv}>
                                {/* Con el código tras #, que no llega al servidor. */}
                                <a
                                    href={`/comun/public/verify#${csv}`}
                                    className="flex items-center gap-3 py-5 sm:gap-8"
                                >
                                    <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:gap-8">
                                        <div className="flex-none text-sm leading-normal text-ink-mute sm:w-[104px]">
                                            {day(publishedOn)}
                                            <span className="sm:hidden"> · </span>
                                            <br className="hidden sm:inline" />
                                            N.º {number}
                                        </div>
                                        <div className="min-w-0">
                                            <h2 className="font-semibold tracking-tight">{title}</h2>
                                            <p className="mt-1 text-sm leading-relaxed text-ink-mute">{summary}</p>
                                            {!anchoredAt && (
                                                <div className="mt-2.5">
                                                    <Pill>Fecha pendiente de confirmar</Pill>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                    <span className="text-ink-mute">
                                        <Icon name="right" />
                                    </span>
                                </a>
                            </li>
                        ))}
                    </ol>
                )}
            </div>
        </>
    );
}
