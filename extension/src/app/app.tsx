import { useEffect, useState } from 'react';
import type { Pending } from '../messages.js';
import { pendingRequest } from '../storage.js';
import { CreateSignature } from './create-signature.js';
import { Folder } from './folder.js';
import { Home } from './home.js';
import { Present } from './present.js';
import { Receive } from './receive.js';
import { Sign } from './sign.js';

export function App() {
    const [pending, setPending] = useState<Pending | null>();

    useEffect(() => {
        // Solo la ventana que abre background.ts enseña la petición.
        void (window.location.hash === '#request' ? pendingRequest() : Promise.resolve(null)).then(setPending);
    }, []);

    // En su propia pestaña.
    if (window.location.hash === '#sign') return <Sign />;
    if (window.location.hash === '#folder') return <Folder />;
    if (pending === undefined) return null;
    if (!pending) return <Home />;
    switch (pending.type) {
        case 'receive':
            return <Receive pending={pending} />;
        case 'present':
            return <Present pending={pending} />;
        case 'createSignature':
            return <CreateSignature pending={pending} />;
    }
}
