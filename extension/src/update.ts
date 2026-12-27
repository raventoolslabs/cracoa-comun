import { unzipSync } from 'fflate';
import { PUBLIC_URL } from './config.js';
import { saveUpdated } from './storage.js';

// La cartera se instala descomprimida: para actualizarla escribe en su propia carpeta y se reinicia. Chrome no dice cuál es, así
// que se elige una vez.

// Lo que falta en los tipos de TypeScript.
type Folder = FileSystemDirectoryHandle & {
    requestPermission(options: { mode: 'readwrite' }): Promise<PermissionState>;
};
declare global {
    interface Window {
        showDirectoryPicker?(options: { mode: 'readwrite' }): Promise<Folder>;
    }
}

const MANIFEST = 'manifest.json';
// La carpeta que lleva dentro el zip (extension/zip.ts).
const PREFIX = 'cartera-comun/';

const download = async (file: string): Promise<Response> => {
    const response = await fetch(new URL(`/comun/public/${file}`, PUBLIC_URL), {
        cache: 'no-store',
        signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`${file} answered ${response.status}`);
    return response;
};

/** La versión que se puede instalar, si es posterior a esta. */
export const newVersion = async (): Promise<string | null> => {
    const { version }: { version: string } = await (await download('cartera-comun.json')).json();
    const current = chrome.runtime.getManifest().version;
    return version.localeCompare(current, 'en', { numeric: true }) > 0 ? version : null;
};

/** chrome.storage no guarda carpetas; IndexedDB, sí. */
const store = <T>(mode: IDBTransactionMode, ask: (folders: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
    new Promise((resolve, reject) => {
        const opening = indexedDB.open('update', 1);
        opening.onupgradeneeded = () => opening.result.createObjectStore('folders');
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
            const request = ask(opening.result.transaction('folders', mode).objectStore('folders'));
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        };
    });

export const savedFolder = async (): Promise<Folder | null> =>
    (await store<Folder | undefined>('readonly', (folders) => folders.get('own'))) ?? null;

const write = async (folder: FileSystemDirectoryHandle, path: string, contents: Uint8Array): Promise<void> => {
    const [name, ...parents] = path.split('/').reverse();
    for (const parent of parents.reverse()) folder = await folder.getDirectoryHandle(parent, { create: true });
    const file = await (await folder.getFileHandle(name, { create: true })).createWritable();
    await file.write(new Uint8Array(contents));
    await file.close();
};

/** Si Chrome ha cargado la cartera de esa carpeta, y no de una copia. */
const isOwn = async (folder: Folder): Promise<boolean> => {
    const name = `check-${crypto.randomUUID()}.txt`;
    try {
        const manifest = await (await folder.getFileHandle(MANIFEST)).getFile();
        if (JSON.parse(await manifest.text()).key !== chrome.runtime.getManifest().key) return false;
        await write(folder, name, new Uint8Array());
        try {
            return (await fetch(chrome.runtime.getURL(name))).ok;
        } finally {
            await folder.removeEntry(name);
        }
    } catch {
        return false;
    }
};

/** Pide la carpeta y la recuerda. `denied`, también si se cierra sin elegir: Chrome no los distingue. */
export const chooseFolder = async (): Promise<'chosen' | 'denied' | 'wrong'> => {
    const folder = await window.showDirectoryPicker!({ mode: 'readwrite' }).catch(() => null);
    if (!folder) return 'denied';
    if (!(await isOwn(folder))) return 'wrong';
    await store('readwrite', (folders) => folders.put(folder, 'own'));
    return 'chosen';
};

const removeOld = async (folder: Folder, files: string[]): Promise<void> => {
    // Llevan un resumen en el nombre: los de la versión anterior no se sobrescriben.
    const assets = await folder.getDirectoryHandle('assets');
    for await (const name of assets.keys()) {
        if (!files.includes(`assets/${name}`)) await assets.removeEntry(name);
    }
};

/**
 * Instala la última versión y reinicia la cartera. Solo vuelve si no ha podido: `click`, hay que pulsar el botón de la cartera;
 * `denied`, hay que elegir otra vez la carpeta; `half`, los archivos han quedado mezclados. `tab`, la página de la web que lo
 * ha pedido.
 */
export const update = async (tab?: number): Promise<'click' | 'denied' | 'offline' | 'half'> => {
    const folder = await savedFolder();
    if (!folder) return 'denied';
    // Chrome lo concede sin preguntar si la carpeta ya se eligió, pero la primera vez desde que se abre hace falta un clic.
    const permission = await folder.requestPermission({ mode: 'readwrite' }).catch(() => 'click' as const);
    if (permission === 'click') return permission;
    if (permission !== 'granted' || !(await isOwn(folder))) return 'denied';

    let files: [string, Uint8Array][];
    try {
        const zip = unzipSync(new Uint8Array(await (await download('cartera-comun.zip')).arrayBuffer()));
        files = Object.entries(zip).map(([path, contents]) => [path.slice(PREFIX.length), contents]);
        const manifest = files.find(([path]) => path === MANIFEST);
        if (JSON.parse(new TextDecoder().decode(manifest?.[1])).key !== chrome.runtime.getManifest().key) {
            throw new Error('That is not the wallet');
        }
    } catch (error) {
        console.error(error);
        return 'offline';
    }

    try {
        // El manifiesto, al final: si algo falla antes, la cartera sigue siendo la anterior y vuelve a ofrecerse la nueva.
        const isLast = ([path]: [string, Uint8Array]) => Number(path === MANIFEST);
        for (const [path, contents] of files.toSorted((a, b) => isLast(a) - isLast(b)))
            await write(folder, path, contents);
        await removeOld(
            folder,
            files.map(([path]) => path),
        );
    } catch (error) {
        console.error(error);
        return 'half';
    }
    await saveUpdated(tab);
    chrome.runtime.reload();
    // Lo siguiente ya es la versión nueva.
    return new Promise(() => {});
};
