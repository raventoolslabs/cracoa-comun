'use client';

import { type ReactNode, useState, useSyncExternalStore } from 'react';
import { Button, ButtonLink, Icon, Outcome } from '@comun/ui/components';
import { useWallet } from '../../../lib/wallet';

// Lo crea extension/zip.ts.
const FILE = '/comun/public/cartera-comun.zip';

const subscribe = () => () => {};
// Firefox y Safari no tienen window.chrome; Chrome en un móvil sí, pero no admite extensiones.
const supportsExtensions = () => 'chrome' in window && !/Mobi|Android/.test(navigator.userAgent);

const reload = () => window.location.reload();

export function WalletInstall() {
    const wallet = useWallet('missing');
    const supported = useSyncExternalStore(subscribe, supportsExtensions, () => true);
    // Para actualizarla hacen falta las instrucciones.
    const [again, setAgain] = useState(false);

    if (wallet === 'ready' && !again) {
        return (
            <Outcome
                tone="brand"
                icon="check"
                title="Ya tienes la cartera"
                text="Está instalada en este navegador. Ya puedes pedir un certificado."
                action={
                    <>
                        <ButtonLink variant="primary" href="/comun/public/certificate">
                            Pedir un certificado
                        </ButtonLink>
                        <ButtonLink href={FILE} download onClick={() => setAgain(true)}>
                            Descargarla otra vez
                        </ButtonLink>
                    </>
                }
            />
        );
    }
    if (!supported) {
        return (
            <Outcome
                tone="warning"
                icon="wallet"
                title="Este navegador no sirve"
                text="La cartera funciona en un ordenador con Chrome, Edge u otro navegador basado en Chromium. Abre allí esta página."
                action={<CopyAddress text={() => window.location.href} />}
            />
        );
    }

    return (
        <>
            <h1 className="text-[30px] leading-[1.12] font-semibold text-balance sm:text-[38px]">Instala la cartera</h1>
            <p className="mt-3.5 max-w-[620px] text-base leading-relaxed text-ink-soft sm:text-[17px]">
                Es una extensión del navegador que guarda tu identidad y tu firma, y te pide confirmar cada certificado.
                Necesitas un ordenador con Chrome, Edge u otro navegador basado en Chromium.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-3">
                <ButtonLink variant="primary" href={FILE} download className="h-11 w-full sm:w-auto sm:px-6">
                    <Icon name="download" />
                    Descargar la cartera
                </ButtonLink>
                <span className="text-[13px] text-ink-mute">Archivo zip de 0,6 MB</span>
            </div>

            <h2 className="mt-10 text-xl font-semibold sm:mt-[52px]">Después de descargarla</h2>
            <ol className="mt-3.5 max-w-[620px]">
                <Step number={1} title="Descomprime el archivo">
                    Deja la carpeta en un sitio fijo. Si la mueves o la borras, la cartera deja de funcionar.
                </Step>
                <Step
                    number={2}
                    title="Abre la página de extensiones"
                    action={<CopyAddress text={() => 'chrome://extensions'} />}
                >
                    Copia{' '}
                    <code className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[.92em] text-ink">
                        chrome://extensions
                    </code>{' '}
                    y pégalo en la barra de direcciones.
                </Step>
                <Step number={3} title="Activa el «Modo de desarrollador»">
                    Es un interruptor que está arriba a la derecha.
                </Step>
                <Step number={4} title="Pulsa «Cargar descomprimida»">
                    Elige la carpeta que has descomprimido.
                </Step>
                <Step
                    number={5}
                    title="Vuelve a esta página"
                    action={
                        <Button onClick={reload} className="h-11">
                            Volver a comprobar
                        </Button>
                    }
                >
                    Recárgala: te dirá si la cartera ya funciona.
                </Step>
            </ol>

            <div className="mt-7 max-w-[620px] border-t border-line-soft pt-5 text-sm leading-relaxed text-ink-mute sm:mt-9">
                <h2 className="text-base font-semibold text-ink">Antes de usarla</h2>
                <p className="mt-1.5">
                    Solo funciona en esta web y no ve ninguna otra página. Se abre con tu DNI o NIE y tu contraseña, y
                    se bloquea sola si dejas de usarla.
                </p>
                <h2 className="mt-5 text-base font-semibold text-ink">Para actualizarla</h2>
                <p className="mt-1.5">
                    Cuando hay una versión nueva, al abrir la cartera sale un botón. Púlsalo y se actualiza en el
                    momento. Tus identidades se conservan.
                </p>
                <p className="mt-2.5">
                    Si la tuya es anterior a la 0.4, no tiene ese botón. Descárgala una última vez, sustituye el
                    contenido de la carpeta y pulsa el botón de recargar de la cartera en la página de extensiones.
                </p>
            </div>
        </>
    );
}

const Step = ({
    number,
    title,
    action,
    children,
}: {
    number: number;
    title: string;
    action?: ReactNode;
    children: ReactNode;
}) => (
    <li className="flex gap-4 border-t border-line-soft py-[18px]">
        <span
            aria-hidden="true"
            className="flex size-7 flex-none items-center justify-center rounded-full border border-line bg-surface-2 text-[13.5px] font-semibold"
        >
            {number}
        </span>
        <div className="min-w-0">
            <h3 className="mt-0.5 font-semibold">{title}</h3>
            <p className="mt-1 text-[14.5px] leading-relaxed text-ink-soft">{children}</p>
            {action && <div className="mt-3">{action}</div>}
        </div>
    </li>
);

function CopyAddress({ text }: { text: () => string }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        await navigator.clipboard.writeText(text());
        setCopied(true);
    };

    return (
        <Button onClick={copy} className="h-11">
            <span aria-live="polite">{copied ? 'Copiada' : 'Copiar dirección'}</span>
        </Button>
    );
}
