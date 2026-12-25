import type { Metadata } from 'next';
import { ComunIcon, Pill } from '@comun/ui/components';

export const metadata: Metadata = { title: 'Cracoa Común: comprueba un dato sin ver el documento' };

const SECTIONS = [
    {
        title: 'Comprobar un certificado',
        text: 'Con el código de verificación y el DNI o NIE de la persona. Verás si está empadronada en Madrid, y nada más de ella.',
    },
    {
        title: 'Boletín',
        text: 'Los anuncios oficiales simulados, completos y con su código para comprobarlos.',
    },
    { title: 'Organismos', text: 'Quién puede emitir certificados y desde cuándo.' },
];

export default function PublicHomePage() {
    return (
        <div className="flex min-h-screen flex-col bg-canvas text-ink">
            <header className="border-b border-line-soft">
                <div className="mx-auto flex max-w-[1200px] items-center gap-2 px-4 py-3.5 sm:gap-3 sm:px-8 sm:py-[18px]">
                    <ComunIcon />
                    <div className="min-w-0 flex-1 text-[15px] font-semibold tracking-tight whitespace-nowrap sm:text-[17px]">
                        Cracoa Común
                    </div>
                    <Pill tone="warning">Prueba, sin validez legal</Pill>
                </div>
            </header>

            <main className="mx-auto w-full max-w-[784px] flex-1 px-4 pt-10 pb-12 sm:px-8 sm:py-[72px]">
                <h1 className="text-[32px] leading-[1.1] font-semibold text-balance sm:text-[46px]">
                    Comprueba un dato sin ver el documento
                </h1>
                <p className="mt-5 max-w-[600px] text-base leading-relaxed text-ink-soft sm:text-lg sm:leading-relaxed">
                    Un ayuntamiento emite un certificado. Quien lo recibe comparte un código, y con él cualquiera
                    comprueba solo el dato que necesita: por ejemplo, que esa persona está empadronada en Madrid.
                </p>

                <h2 className="mt-11 mb-4 text-xl font-semibold sm:mt-16">Qué podrás hacer aquí</h2>
                <ul className="divide-y divide-line-soft border-y border-line-soft">
                    {SECTIONS.map(({ title, text }) => (
                        <li
                            key={title}
                            className="flex flex-col items-start gap-2 py-5 sm:flex-row sm:justify-between sm:gap-8"
                        >
                            <div className="max-w-[520px]">
                                <h3 className="font-semibold">{title}</h3>
                                <p className="mt-1 text-sm leading-relaxed text-ink-mute">{text}</p>
                            </div>
                            <Pill>Próximamente</Pill>
                        </li>
                    ))}
                </ul>
            </main>

            <footer className="border-t border-line-soft bg-surface">
                <p className="mx-auto max-w-[784px] px-4 py-6 text-sm leading-relaxed text-ink-mute sm:px-8">
                    <strong className="font-semibold text-ink">Esto es un laboratorio.</strong> Las personas son
                    ficticias y los organismos, simulados. Nada de lo que se emite o se comprueba aquí sirve para un
                    trámite real.
                </p>
            </footer>
        </div>
    );
}
