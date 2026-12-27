import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon } from '@comun/ui/components';

export const metadata: Metadata = { title: 'Cracoa Común: comprueba un dato sin ver el documento' };

const SECTIONS = [
    {
        title: 'Pedir un certificado',
        text: 'Identifícate con Cl@ve de pruebas y descarga el certificado de empadronamiento.',
        href: '/public/certificate',
    },
    {
        title: 'Comprobar un documento',
        text: 'Un certificado, con su código y el DNI o NIE de la persona: verás si está en el padrón de Madrid, y nada más de ella. O un anuncio, solo con su código. O un PDF firmado, con el propio archivo.',
        href: '/public/verify',
    },
    {
        title: 'Mi firma',
        text: 'Crea tu identidad con Cl@ve de pruebas para pedir certificados y firmar documentos PDF desde tu cartera, o anula tu firma.',
        href: '/public/signature',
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
                {SECTIONS.map(({ title, text, href }) => (
                    <li key={title}>
                        <Link href={href} className="flex items-center justify-between gap-6 py-5">
                            <div className="max-w-[520px]">
                                <h3 className="font-semibold">{title}</h3>
                                <p className="mt-1 text-sm leading-relaxed text-ink-mute">{text}</p>
                            </div>
                            <span className="text-ink-mute">
                                <Icon name="right" />
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </>
    );
}
