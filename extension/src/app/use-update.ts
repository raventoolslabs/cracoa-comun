import { useCallback, useEffect, useRef, useState } from 'react';
import { takeUpdated, takeUpdateTab } from '../storage.js';
import { newVersion, savedFolder, update } from '../update.js';

/** Lo que se dice de la versión: `folder`, falta elegir la carpeta; `updated`, se acaba de actualizar. */
export type UpdateState = 'none' | 'folder' | 'available' | 'busy' | 'updated' | 'offline' | 'half';

export const openFolderTab = () => chrome.tabs.create({ url: 'index.html#folder' });

export const useUpdate = (): [UpdateState, () => void] => {
    const [state, setState] = useState<UpdateState>('none');

    // La página de la web que lo ha pedido, para recargarla al acabar.
    const tab = useRef<number>(undefined);

    const start = useCallback(async () => {
        setState('busy');
        const problem = await update(tab.current);
        if (problem === 'offline' || problem === 'half') return setState(problem);
        setState('available');
        if (problem === 'denied') await openFolderTab();
    }, []);

    useEffect(() => {
        const read = async () => {
            if (await takeUpdated()) return setState('updated');
            // Se ha pulsado el botón en la web.
            tab.current = (await takeUpdateTab()) ?? undefined;
            if (tab.current !== undefined) return start();
            const available = await newVersion().catch(() => null);
            if (window.showDirectoryPicker && !(await savedFolder())) return setState('folder');
            if (available) setState('available');
        };
        void read();
    }, [start]);

    return [state, () => void start()];
};
