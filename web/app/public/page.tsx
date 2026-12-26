import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon, Pill } from '@comun/ui/components';

export const metadata: Metadata = { title: 'Cracoa Común: comprueba un dato sin ver el documento' };

const SECTIONS = [
    {
        title: 'Pedir un certificado',
        text: 'Elige una persona ficticia y recibe su certificado de empadronamiento en tu cartera.',
        href: '/public/certificate',
    },
    {
        title: 'Comprobar un anuncio',
        text: 'Con su código de verificación. Verás el documento completo y si es auténtico.',
        href: '/public/verify',
    },
    {
        title: 'Boletín',
        text: 'Los anuncios oficiales simulados, completos y con su código para comprobarlos.',
        href: '/public/bulletin',
    },
    {
        title: 'Organismos',
        text: 'Quién puede emitir certificados y desde cuándo.',
        href: '/public/organisms',
    },
    {
        title: 'Comprobar un certificado',
        text: 'Con el código de verificación y el DNI o NIE de la persona. Verás si está empadronada en Madrid, y nada más de ella.',
    },
];

export default function PublicHomePage() {
    return (
        <>
            <h1 className="text-[32px] leading-[1.1] font-semibold text-balance sm:text-[46px]">
                Comprueba un dato sin ver el documento
            </h1>
            <p className="mt-5 max-w-[600px] text-base leading-relaxed text-ink-soft sm:text-lg sm:leading-relaxed">
                Un ayuntamiento emite un certificado. Quien lo recibe comparte un código, y con él cualquiera comprueba
                solo el dato que necesita: por ejemplo, que esa persona está empadronada en Madrid.
            </p>

            <h2 className="mt-11 mb-4 text-xl font-semibold sm:mt-16">Qué puedes hacer aquí</h2>
            <ul className="divide-y divide-line-soft border-y border-line-soft">
                {SECTIONS.map(({ title, text, href }) => {
                    const content = (
                        <div className="max-w-[520px]">
                            <h3 className="font-semibold">{title}</h3>
                            <p className="mt-1 text-sm leading-relaxed text-ink-mute">{text}</p>
                        </div>
                    );
                    return (
                        <li key={title}>
                            {href ? (
                                <Link href={href} className="flex items-center justify-between gap-6 py-5">
                                    {content}
                                    <span className="text-ink-mute">
                                        <Icon name="right" />
                                    </span>
                                </Link>
                            ) : (
                                <div className="flex flex-col items-start gap-2 py-5 sm:flex-row sm:justify-between sm:gap-6">
                                    {content}
                                    <Pill>Próximamente</Pill>
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>
        </>
    );
}
