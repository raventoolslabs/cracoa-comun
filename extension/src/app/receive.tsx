import { Button, Heading } from '@comun/ui/components';
import { useState } from 'react';
import { ISSUER_URL, PUBLIC_URL } from '../config.js';
import { claim } from '../issuance.js';
import type { Pending, Receipt, ReceiptMessage } from '../messages.js';
import { accessKeys, addCertificate } from '../storage.js';
import { Screen } from './pieces.js';

export function Receive({ offer, onSaved }: { offer: Pending; onSaved: () => void }) {
    const [saving, setSaving] = useState(false);

    const answer = (receipt: Receipt) =>
        chrome.runtime.sendMessage<ReceiptMessage>({ type: 'receipt', id: offer.id, receipt });
    // La página cuenta lo que ha pasado: aquí no queda nada que enseñar.
    const close = async (receipt: Receipt) => {
        await answer(receipt);
        window.close();
    };
    const accept = async () => {
        setSaving(true);
        try {
            await addCertificate(await claim(ISSUER_URL, offer.code, await accessKeys()));
        } catch (error) {
            console.error(error);
            return close('failed');
        }
        await answer('saved');
        onSaved();
    };

    return (
        <Screen
            title="Certificado"
            footer={
                <>
                    <Button onClick={() => close('rejected')} disabled={saving}>
                        Rechazar
                    </Button>
                    <Button variant="primary" onClick={accept} disabled={saving}>
                        {saving ? 'Guardando…' : 'Guardar'}
                    </Button>
                </>
            }
        >
            <Heading className="text-[21px] leading-tight">¿Guardar este certificado en tu cartera?</Heading>
            <p className="mt-2 mb-4 text-sm leading-relaxed text-ink-soft">
                Te lo ofrece el <strong className="font-semibold">Ayuntamiento de Madrid (simulado)</strong> desde{' '}
                {new URL(PUBLIC_URL).host}.
            </p>
            <div className="rounded-[14px] border border-line bg-surface px-4 py-3.5">
                <h2 className="text-base font-semibold">Certificado de empadronamiento</h2>
                <p className="mt-1 text-[13.5px] leading-normal text-ink-mute">
                    Incluye tu nombre, municipio, domicilio, desde cuándo estás en el padrón y cuántas personas viven
                    contigo.
                </p>
            </div>
            <p className="mt-4 text-[13.5px] leading-relaxed text-ink-mute">
                Se queda en este navegador. Nadie lo ve hasta que tú lo compartas.
            </p>
        </Screen>
    );
}
