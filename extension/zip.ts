import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import wallet from './package.json' with { type: 'json' };

// Lo que descargan /comun/public/wallet y, para actualizarse, la propia cartera (src/update.ts). Dentro de una carpeta, para que
// al descomprimirlo no queden ficheros sueltos.
const SOURCE = join(import.meta.dirname, 'dist');
const TARGET = join(import.meta.dirname, '../web/public/public');

const files = readdirSync(SOURCE, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(SOURCE.length + 1));

mkdirSync(TARGET, { recursive: true });
writeFileSync(join(TARGET, 'cartera-comun.json'), JSON.stringify({ version: wallet.version }));
writeFileSync(
    join(TARGET, 'cartera-comun.zip'),
    zipSync(
        Object.fromEntries(files.map((file) => [`cartera-comun/${file}`, readFileSync(join(SOURCE, file))])),
        // Fija: el mismo código da el mismo fichero.
        { mtime: '2026-01-01' },
    ),
);
