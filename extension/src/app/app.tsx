import type { PersonCertificateInfo } from '@comun/core/x509';
import { useEffect, useState } from 'react';
import { isEmpty, readLegacy } from '../identity.js';
import type { Pending } from '../messages.js';
import { keepOpen, pendingRequest, storedIdentities } from '../storage.js';
import { CreateIdentity } from './create-identity.js';
import { Folder } from './folder.js';
import { Home } from './home.js';
import { Import } from './import.js';
import { Present } from './present.js';
import { Receive } from './receive.js';
import { Sign } from './sign.js';
import { Start } from './start.js';
import { Migrate, Unlock } from './unlock.js';
import { UpdateNotice } from './update-notice.js';
import { useOpen } from './use-open.js';
import { useUpdate } from './use-update.js';

/** Mientras se usa no se bloquea. */
const useKeepOpen = () =>
    useEffect(() => {
        let last = 0;
        const used = () => {
            if (Date.now() - last < 30_000) return;
            last = Date.now();
            void keepOpen();
        };
        used();
        const events = ['pointerdown', 'keydown'] as const;
        for (const event of events) window.addEventListener(event, used);
        return () => {
            for (const event of events) window.removeEventListener(event, used);
        };
    }, []);

export function App() {
    const [pending, setPending] = useState<Pending | null>();
    useKeepOpen();

    useEffect(() => {
        // Solo la ventana que abre background.ts enseña la petición.
        void (window.location.hash === '#request' ? pendingRequest() : Promise.resolve(null)).then(setPending);
    }, []);

    // En su propia pestaña.
    if (window.location.hash === '#sign') return <Sign />;
    if (window.location.hash === '#folder') return <Folder />;
    if (window.location.hash === '#import') return <Import />;
    if (pending === undefined) return null;
    if (!pending) return <Wallet />;
    switch (pending.type) {
        case 'receive':
            return <Receive pending={pending} />;
        case 'present':
            return <Present pending={pending} />;
        case 'createSignature':
            return <CreateIdentity pending={pending} />;
    }
}

/** Lo que se ve bloqueada: nadie todavía, la firma de la cartera anterior sin convertir, o el DNI y la contraseña. */
type Locked = 'empty' | PersonCertificateInfo | 'locked';

const readLocked = async (): Promise<Locked> => {
    if (await isEmpty()) return 'empty';
    // Con otras identidades, la de la cartera anterior se abre como las demás.
    return (await storedIdentities()).length === 0 ? (await readLegacy())! : 'locked';
};

function Wallet() {
    const open = useOpen();
    const [update, startUpdate] = useUpdate();
    const [locked, setLocked] = useState<Locked>();
    const [adding, setAdding] = useState(false);
    useEffect(() => {
        // Al quitar la última identidad vuelve al principio.
        if (open === null) void readLocked().then(setLocked);
    }, [open]);

    const notice = <UpdateNotice state={update} onUpdate={startUpdate} />;
    if (open) return <Home open={open} notice={notice} />;
    if (open === undefined || !locked) return null;
    if (locked === 'empty') return <Start notice={notice} />;
    if (adding) return <Start onBack={() => setAdding(false)} />;
    if (locked === 'locked') return <Unlock notice={notice} onAdd={() => setAdding(true)} />;
    return <Migrate info={locked} notice={notice} />;
}
