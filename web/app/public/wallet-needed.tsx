import { Button, ButtonLink } from '@comun/ui/components';
import type { Wallet } from '../../lib/wallet';
import { Outcome } from './outcome';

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
        <Outcome
            tone="warning"
            icon="wallet"
            title="Actualiza tu cartera"
            text="La que tienes es de una versión anterior y no sirve para esto. Descárgala otra vez y sustituye la carpeta."
            action={
                <ButtonLink variant="primary" href="/comun/public/wallet">
                    Actualizar la cartera
                </ButtonLink>
            }
        />
    );
