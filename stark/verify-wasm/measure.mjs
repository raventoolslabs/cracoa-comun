// Mide verify-wasm en Chromium headless con las pruebas que deja el bench en target/fase0/.
// Uso, desde stark/: node verify-wasm/measure.mjs composite succinct
import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = join(import.meta.dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm' };
const RUNS = 5;

// Sirve stark/ en local: un .wasm no se carga desde file://.
const server = createServer(async (req, res) => {
    const path = normalize(join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!path.startsWith(ROOT)) return res.writeHead(403).end();
    try {
        res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(await readFile(path));
    } catch {
        res.writeHead(404).end();
    }
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
const page = await browser.newPage();
// Cualquier página de pkg/ sirve: solo importa su URL, para resolver ./verify_wasm.js.
await page.goto(`${base}/verify-wasm/pkg/verify_wasm.js`);

for (const mode of process.argv.slice(2)) {
    const result = await page.evaluate(
        async ({ mode, runs }) => {
            const { default: init, verify } = await import('./verify_wasm.js');
            const load = performance.now();
            await init();
            const loadMs = performance.now() - load;
            const receipt = new Uint8Array(await (await fetch(`/target/fase0/${mode}.bin`)).arrayBuffer());
            const hex = (await (await fetch(`/target/fase0/${mode}.id`)).text()).trim();
            const id = new Uint8Array(hex.match(/../g).map((b) => parseInt(b, 16)));

            const times = [];
            for (let i = 0; i < runs; i++) {
                const start = performance.now();
                verify(receipt, id);
                times.push(performance.now() - start);
            }
            // Una prueba alterada tiene que fallar también aquí.
            const tampered = receipt.slice();
            tampered[tampered.length >> 1] ^= 1;
            let rejected = false;
            try {
                verify(tampered, id);
            } catch {
                rejected = true;
            }
            return { loadMs, times, rejected };
        },
        { mode, runs: RUNS },
    );
    const mean = result.times.reduce((a, b) => a + b, 0) / result.times.length;
    console.log(
        `| ${mode} | ${result.loadMs.toFixed(0)} | ${mean.toFixed(0)} | ${Math.max(...result.times).toFixed(0)} | ${result.rejected ? 'sí' : 'NO'} |`,
    );
}

await browser.close();
server.close();
