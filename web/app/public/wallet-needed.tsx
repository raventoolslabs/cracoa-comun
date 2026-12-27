'use client';

import { Button, ButtonLink, Outcome } from '@comun/ui/components';
import { useState } from 'react';
import type { Wallet } from '../../lib/wallet';

/** Lo que se ve donde hace falta la cartera, si no está o es anterior. */
export const WalletNeeded = ({ wallet }: { wallet: Exclude<Wallet, 'ready'> }) =>
    wallet === 'missing' ? (
        <Outcome
            tone="warning"
            icon="wallet"
            title="Te falta la cartera"
            text="Es una extensión de tu navegador con la que confirmas lo que pides. Instálala y vuelve a esta página."
            action={
                <>
                    <ButtonLink variant="primary" href="/comun/public/wallet">
                        Instalar la cartera
                    </ButtonLink>
                    <Button onClick={() => window.location.reload()}>Volver a comprobar</Button>
                </>
            }
        />
    ) : (
        <WalletOutdated />
    );

function WalletOutdated() {
    const [busy, setBusy] = useState(false);
    const update = window.comun?.update;

    if (!update) {
        return (
            <Outcome
                tone="warning"
                icon="wallet"
                title="Actualiza tu cartera"
                text="La que tienes todavía no se actualiza con un botón. Descárgala una última vez y sustituye la carpeta."
                action={
                    <ButtonLink variant="primary" href="/comun/public/wallet">
                        Ver cómo se hace
                    </ButtonLink>
                }
            />
        );
    }
    const start = () => {
        setBusy(true);
        update();
        // Al acabar se recarga la página. Si no, es que ha fallado o se ha cerrado la cartera.
        setTimeout(() => setBusy(false), 20_000);
    };
    return (
        <Outcome
            tone="warning"
            icon="wallet"
            title="Actualiza tu cartera"
            text={
                busy
                    ? 'Si la cartera te lo pide, pulsa «Actualizar ahora». Después se recarga esta página y puedes seguir.'
                    : 'Para esto hace falta la versión nueva. Lo que guardas en la cartera se conserva.'
            }
            action={
                <Button variant="primary" onClick={start} disabled={busy}>
                    {busy ? 'Actualizando…' : 'Actualizar la cartera'}
                </Button>
            }
        />
    );
}
