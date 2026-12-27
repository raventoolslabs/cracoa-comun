import { Button } from '@comun/ui/components';
import { useState } from 'react';
import { exportIdentity, type Open } from '../identity.js';
import { Fields, PasswordField, useSlowForm } from './password-form.js';
import { Intro, Screen, Warning } from './pieces.js';

/** Descargar el archivo con el que se sigue en otro ordenador. */
export function Export({ open, onBack }: { open: Open; onBack: () => void }) {
    const [file, setFile] = useState<string | null>(null);
    const { busy, onSubmit, alert } = useSlowForm(async (form) => {
        const name = await exportIdentity(open.id, String(form.get('password')));
        setFile(name);
        return name ? null : 'Esa no es tu contraseña. Escríbela otra vez.';
    });

    if (file) {
        return (
            <Screen
                title="Exportar"
                footer={
                    <Button variant="primary" onClick={onBack}>
                        Volver a la cartera
                    </Button>
                }
            >
                <Intro badge={{ tone: 'brand', icon: 'check' }} title="Certificados exportados">
                    Están en tus descargas, en este archivo:
                    <br />
                    <span className="font-mono text-[13px] break-all text-ink">{file}</span>
                </Intro>
                <p className="mt-3 text-sm leading-relaxed text-ink-soft">
                    El archivo deja de servir si anulas la firma o creas otra. Entonces vuelve a exportarlos.
                </p>
            </Screen>
        );
    }
    return (
        <Screen
            title="Exportar"
            onBack={onBack}
            footer={
                <Button variant="primary" type="submit" form="export" disabled={busy}>
                    {busy ? 'Un momento…' : 'Exportar'}
                </Button>
            }
        >
            <Intro title="Exporta tus certificados">
                Se descarga un archivo con tu identidad y tu firma, para seguir con ellas en otro ordenador.
            </Intro>
            <form id="export" onSubmit={onSubmit}>
                <Fields>
                    <PasswordField hint="La misma que abrirá el archivo." />
                    {alert}
                </Fields>
            </form>
            <Warning>
                <strong className="font-semibold">Guárdalo donde solo entres tú.</strong> Quien lo tenga puede intentar
                adivinar la contraseña, y con ella firmaría en tu nombre.
            </Warning>
        </Screen>
    );
}
