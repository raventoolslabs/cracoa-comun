import type { Receipt } from '@comun/core/issuance';
import { Button, Heading } from '@comun/ui/components';
import { useState } from 'react';
import { ISSUER_URL, PUBLIC_URL } from '../config.js';
import { claim } from '../issuance.js';
import type { Pending, ReceiptMessage } from '../messages.js';
import { accessKeys } from '../storage.js';
import { Screen } from './pieces.js';

export function Confirm({ offer }: { offer: Pending }) {
    const [busy, setBusy] = useState(false);

    // La página cuenta lo que ha pasado y descarga el PDF: aquí no queda nada.
    const close = async (receipt: Receipt) => {
        await chrome.runtime.sendMessage<ReceiptMessage>({ type: 'receipt', id: offer.id, receipt });
        window.close();
    };
    const confirm = async () => {
        setBusy(true);
        try {
            const { csv, expires_at, pdf } = await claim(ISSUER_URL, offer.code, await accessKeys());
            await close({ csv, expires_at, pdf });
        } catch (error) {
            console.error(error);
            await close('failed');
        }
    };

    return (
        <Screen
            title="Petición"
            footer={
                <>
                    <Button onClick={() => close('rejected')} disabled={busy}>
                        Rechazar
                    </Button>
                    <Button variant="primary" onClick={confirm} disabled={busy}>
                        {busy ? 'Un momento…' : 'Confirmar'}
                    </Button>
                </>
            }
        >
            <Heading className="text-[21px] leading-tight">¿Pedir este certificado?</Heading>
            <p className="mt-2 mb-4 text-sm leading-relaxed text-ink-soft">
                Lo emite el <strong className="font-semibold">Ayuntamiento de Madrid (simulado)</strong> desde{' '}
                {new URL(PUBLIC_URL).host}.
            </p>
            <div className="rounded-[14px] border border-line bg-surface px-4 py-3.5">
                <h2 className="text-base font-semibold">Certificado de empadronamiento</h2>
                <p className="mt-1 text-[13.5px] leading-normal text-ink-mute">
                    Incluye tu nombre, DNI o NIE, municipio, domicilio, desde cuándo estás en el padrón y cuántas
                    personas viven contigo.
                </p>
            </div>
            <p className="mt-4 text-[13.5px] leading-relaxed text-ink-soft">
                Se descargará en PDF, con un código. Quien tenga ese código y tu DNI o NIE podrá comprobar que estás en
                el padrón de Madrid y si llevas más de 3 años.
            </p>
            <p className="mt-3 text-[13.5px] leading-relaxed text-ink-mute">La cartera no guarda el certificado.</p>
        </Screen>
    );
}
