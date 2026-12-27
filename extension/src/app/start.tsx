import { ButtonLink } from '@comun/ui/components';
import type { ReactNode } from 'react';
import { SIGNATURE_URL } from '../config.js';
import { Intro, Screen } from './pieces.js';

/** Añadir una identidad: la primera o, con `onBack`, otra más. */
export const Start = ({ notice, onBack }: { notice?: ReactNode; onBack?: () => void }) => (
    <Screen title={onBack ? 'Otra identidad' : 'Mi cartera'} onBack={onBack}>
        {notice}
        {onBack ? (
            <Intro title="Añade otra identidad">
                Cada una tiene su contraseña. Para cambiar de una a otra, se bloquea la cartera y se abre con el otro
                DNI.
            </Intro>
        ) : (
            <Intro title="Crea tu identidad">
                Con ella firmas documentos y confirmas lo que pides en Cracoa Común.
            </Intro>
        )}
        <div className="mt-5 flex flex-col gap-3.5">
            <Way title="Nueva, con Cl@ve" text="Te identificas una vez y eliges una contraseña.">
                <ButtonLink variant="primary" href={SIGNATURE_URL} target="_blank" className="h-11 w-full">
                    Crear identidad
                </ButtonLink>
            </Way>
            <Way title="Desde un archivo" text="Si exportaste tus certificados de otra cartera.">
                {/* En su pestaña: esta ventana se cierra al elegir un archivo. */}
                <ButtonLink href="#import" target="_blank" className="h-11 w-full">
                    Importar certificados
                </ButtonLink>
            </Way>
        </div>
    </Screen>
);

const Way = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
    <section className="rounded-[14px] border border-line bg-surface p-4">
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        <p className="mt-1 mb-3.5 text-[13.5px] leading-relaxed text-ink-mute">{text}</p>
        {children}
    </section>
);
