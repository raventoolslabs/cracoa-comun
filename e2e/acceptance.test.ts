// La primera entrega, de principio a fin y en un navegador. Con E2E_SHOTS=carpeta guarda cada pantalla.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { DOCUMENT_REGISTRY, documentRegistryAbi } from '@comun/core/contracts';
import { documentIdOf, formatCsv, parseCsv } from '@comun/core/csv';
import { disclose, hide } from '@comun/core/disclosure';
import { type Identity, openIdentity } from '@comun/core/identity';
import { generateKeyPair } from '@comun/core/pqc';
import { seal, type Sealed, signingEntry } from '@comun/core/signing';
import { imprintOf, readTimestamp } from '@comun/core/timestamp';
import { readCertificate, readPersonCertificate } from '@comun/core/x509';
import PDFDocument from 'pdfkit';
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright-core';
import { createPublicClient, http, stringToHex } from 'viem';
import { claim, readOffer } from '../extension/src/issuance.js';
import {
    ADMIN_URL,
    CLAVE_URL,
    type Environment,
    ISSUER,
    PUBLIC_URL,
    startEnvironment,
    TSA,
    USERS,
} from './environment.js';

const SITE = `${PUBLIC_URL}/comun/public`;
const ISSUER_URL = `${PUBLIC_URL}/comun/api/public/issuer`;
const CLAVE_API = `${PUBLIC_URL}/comun/api/public/clave`;
const [ANA, OMAR] = ['99999999R', 'X0000000T'];
const SHOTS = process.env.E2E_SHOTS;
/** Lo que no ve quien pide su certificado. */
const JARGON = /\bclaves?\b|\bfirma|\bhash\b|blockchain/i;
const SIZES = [
    { width: 1280, height: 800 },
    { width: 360, height: 740 },
];

/** El código del certificado de quien no está entre las personas ficticias. */
let elena = '';
let env: Environment;
let browser: Browser;
let page: Page;
const sent: string[] = [];
const errors: string[] = [];

/** Sin navegador ni cartera: se identifica en Cl@ve y canjea la oferta como lo harían ellos. */
const issue = async (idNumber: string, seed = generateKeyPair().seed) => {
    const send = (url: string, fields: Record<string, string>) =>
        fetch(url, { method: 'POST', body: new URLSearchParams(fields), redirect: 'manual' });
    const started = await fetch(`${CLAVE_API}/start`, { method: 'POST' });
    const { url, fields } = (await started.json()) as { url: string; fields: Record<string, string> };
    const answer = await (await send(url, { ...fields, who: idNumber })).text();
    const SAMLResponse = /name="SAMLResponse" value="([^"]*)"/.exec(answer)![1];
    const back = await send(`${CLAVE_API}/response`, { SAMLResponse, RelayState: fields.RelayState });
    const response = await fetch(`${ISSUER_URL}/offers`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: started.headers.get('set-cookie')!.split(';')[0] },
        body: JSON.stringify({ code: back.headers.get('location')!.split('#code=')[1] }),
    });
    const { offer } = (await response.json()) as { offer: unknown };
    return claim(ISSUER_URL, readOffer(offer, ISSUER_URL)!, seed);
};

/** El lote sale al arrancar el servidor, y tarda unos segundos en estar en la red. */
const register = async () => {
    await env.restartApi();
    for (let i = 0; i < 40; i++) {
        const [{ count }] = await env.query('SELECT count(*) FROM app_comun.certificate WHERE registered_at IS NULL');
        if (count === '0') return;
        await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.fail('the certificates are not registered');
};

const currentPage = () => page;

/** Que nada se salga, a lo ancho de un escritorio y de un móvil, en claro y en oscuro. */
const look = async (name: string, page: Page = currentPage()) => {
    for (const size of SIZES) {
        await page.setViewportSize(size);
        const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(extra <= 0, `${name} is ${extra}px too wide at ${size.width}`);
        const text = await page.locator('body').innerText();
        // La cartera no lo repite: lo dicen la web y cada documento.
        if (!page.url().startsWith('chrome-extension:')) {
            assert.match(text, /sin validez legal|esto es un laboratorio/i, name);
        }
        // Sin la cabecera, que lleva a «Mi firma».
        const main = await page.locator('main').innerText();
        if (/^(pedir|demostrar)/.test(name)) assert.doesNotMatch(main, JARGON, name);
        if (!SHOTS) continue;
        for (const colorScheme of ['light', 'dark'] as const) {
            await page.emulateMedia({ colorScheme });
            await page.screenshot({ path: join(SHOTS, `${name}-${size.width}-${colorScheme}.png`), fullPage: true });
        }
    }
};
const title = (text: string) => page.getByRole('heading', { level: 1, name: text }).waitFor();
const check = async (csv: string, idNumber: string) => {
    await page.goto('about:blank');
    await page.goto(`${SITE}/verify#${csv}`);
    await page.getByLabel('DNI o NIE de la persona').fill(idNumber);
    await page.getByRole('button', { name: 'Comprobar', exact: true }).click();
};

/** Cada paso sigue al anterior: si uno falla, los demás no dirían nada. */
let broken = false;
const step = (name: string, run: () => Promise<void> | void) =>
    it(name, async (test) => {
        if (broken) return test.skip();
        broken = true;
        await run();
        broken = false;
    });

before(async () => {
    if (SHOTS) mkdirSync(SHOTS, { recursive: true });
    [env, browser] = await Promise.all([startEnvironment({ prover: process.env.COMUN_PROVER }), chromium.launch()]);
    const context = await browser.newContext({ locale: 'es-ES' });
    context.setDefaultTimeout(8_000);
    page = await context.newPage();
    page.on('request', (request) => sent.push(`${request.url()} ${request.postData() ?? ''}`));
    page.on('pageerror', (error) => errors.push(String(error)));
    await env.admin('marta', '/organisms', {
        code: ISSUER,
        name: 'Ayuntamiento de Madrid (simulado)',
        authority: 'PRB000003',
    });
    await env.admin('marta', '/organisms', {
        code: TSA,
        name: 'Sellado de Tiempo (simulado)',
        authority: 'PRB000003',
        role: 'timestamper',
    });
});
after(async () => {
    await browser?.close();
    await env?.stop();
});

/** La administración, como una de las personas de USERS. */
const enter = async (user: string, path = '') => {
    await page.context().clearCookies();
    await page.context().addCookies([{ name: 'session', value: user, url: ADMIN_URL }]);
    await page.unroute('**/api/apps/comun/me');
    await page.route('**/api/apps/comun/me', (route) => route.fulfill({ json: USERS[user] }));
    await page.goto(`${ADMIN_URL}/comun${path}`);
};

describe('el registro, sin entrar con ninguna cuenta', () => {
    step('enseña los organismos, con las huellas publicadas fuera de la red', async () => {
        await page.goto(`${SITE}/organisms`);
        await page.getByText('Ayuntamiento de Madrid').first().waitFor();
        await page.getByText('pone la fecha a las firmas desde').waitFor();
        await look('organismos');
        await page.locator('details').evaluateAll((all) => all.forEach((one) => one.setAttribute('open', '')));
        const shown = (await page.locator('main').innerText()).replace(/\s/g, '');
        const published = JSON.stringify(env.published).match(/[0-9a-f]{64}/g) ?? [];
        assert.ok(published.length >= 2);
        for (const fingerprint of published) assert.ok(shown.includes(fingerprint), fingerprint);
    });

    step('el servicio de fecha sella una firma, y solo con su huella', async () => {
        const signature = crypto.getRandomValues(new Uint8Array(64));
        const ask = (imprint: string) =>
            fetch(`${PUBLIC_URL}/comun/api/public/timestamp`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ imprint }),
            });
        const response = await ask(Buffer.from(imprintOf(signature)).toString('hex'));
        assert.equal(response.status, 200);
        const stamp = readTimestamp(new Uint8Array(await response.arrayBuffer()), signature);
        assert.ok(stamp && Math.abs(Date.now() - stamp.time.getTime()) < 60_000);
        assert.equal(readCertificate(stamp.certificate)?.subject.code, TSA);
        assert.equal((await ask('nada')).status, 400);
    });

    step('la administración elige qué hace un organismo', async () => {
        await enter('marta');
        await page.getByRole('button', { name: 'Añadir organismo' }).click();
        await page.getByLabel('Qué hace').selectOption({ label: 'Pone la fecha a las firmas' });
        await look('admin-organismo');
        await page.goto(`${ADMIN_URL}/comun/organisms/${TSA}`);
        await page.getByText('Pone la fecha a las firmas').waitFor();
        await look('admin-fecha');
    });

    step('un anuncio se ve entero con su código, sin DNI', async () => {
        await env.restartApi();
        await page.goto(`${SITE}/bulletin`);
        const [{ csv }] = await env.query('SELECT csv FROM app_comun.announcement ORDER BY number LIMIT 1');
        await page.goto(`${SITE}/verify`);
        await page.getByLabel('Código de verificación').fill(csv);
        await page.getByRole('button', { name: 'Comprobar', exact: true }).click();
        await title('Anuncio auténtico');
        await look('anuncio');
    });
});

describe('pedir un certificado', () => {
    // La extensión necesita su propio navegador, con un perfil.
    let context: BrowserContext;
    let previous: Page;
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    /** Va a Cl@ve y vuelve; `who`, uno de los botones del simulado. */
    const identify = async (who: string, from = 'certificate') => {
        await button('Identificarme con Cl@ve').click();
        await page.waitForURL(CLAVE_URL);
        await page.getByRole('button', { name: who }).click();
        await page.waitForURL(`${SITE}/${from}`);
    };
    const request = async () => {
        const opened = context.waitForEvent('page');
        await button('Pedir certificado').click();
        const wallet = await opened;
        await wallet.getByRole('heading', { name: '¿Pedir este certificado?' }).waitFor();
        await title('Confírmalo en tu cartera');
        return wallet;
    };
    /** La cartera, en la ventana que abre Chrome: en claro y en oscuro. */
    const lookWallet = async (wallet: Page, name: string, jargon: RegExp | null = JARGON) => {
        await wallet.setViewportSize({ width: 360, height: 600 });
        const main = wallet.locator('main');
        assert.ok(
            await main.evaluate(
                (node) =>
                    node.scrollWidth <= node.clientWidth &&
                    // Con el aviso de la versión, la portada se desplaza.
                    (node.scrollHeight <= node.clientHeight || node.querySelector('[role=status]')),
            ),
            name,
        );
        if (jargon) assert.doesNotMatch(await wallet.locator('body').innerText(), jargon);
        for (const colorScheme of SHOTS ? (['light', 'dark'] as const) : []) {
            await wallet.emulateMedia({ colorScheme });
            await wallet.screenshot({ path: join(SHOTS!, `${name}-${colorScheme}.png`) });
        }
    };

    /** La cartera, al pulsar su icono. */
    const openWallet = async (from = context) => {
        const home = await from.newPage();
        await home.goto(`chrome-extension://${new URL(context.serviceWorkers()[0].url()).host}/index.html`);
        return home;
    };

    /** Un navegador con la cartera recién instalada, y la pestaña que abre ella para que se elija su carpeta. */
    const install = async (): Promise<[BrowserContext, Page]> => {
        const extension = join(import.meta.dirname, '../extension/dist');
        const installed = await chromium.launchPersistentContext('', {
            channel: 'chromium',
            locale: 'es-ES',
            args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
        });
        installed.setDefaultTimeout(8_000);
        const isFolder = (tab: Page) => tab.url().endsWith('/index.html#folder');
        for (let i = 0; i < 40 && !installed.pages().some(isFolder); i++) {
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
        return [installed, installed.pages().find(isFolder)!];
    };

    before(async () => {
        let folder: Page;
        [context, folder] = await install();
        await folder.close();
        previous = page;
        page = await context.newPage();
        page.on('pageerror', (error) => errors.push(String(error)));
    });
    after(async () => {
        await context.close();
        page = previous;
    });

    const PASSWORD = 'una contraseña larga';
    type Kept = {
        local: { identities?: { sealed: Sealed; exported: boolean }[] };
        session: { open?: { holder: number[] } };
    };
    /** Todo lo que guarda la cartera. En texto: aquí no están los tipos de Chrome. */
    const storage = (from = context) =>
        from
            .serviceWorkers()[0]
            .evaluate<Kept>(
                'Promise.all([chrome.storage.local.get(null), chrome.storage.session.get(null)]).then(([local, session]) => ({ local, session }))',
            );
    /** Que nada de eso diga de quién es, ni en texto ni en números. */
    const assertUnreadable = (kept: unknown, { signing, holder, certificate }: Identity, password: string) => {
        const text = JSON.stringify(kept);
        const { subject } = readPersonCertificate(certificate)!;
        for (const secret of [subject.idNumber, subject.name, password]) {
            assert.ok(!text.includes(secret), secret);
            assert.ok(!text.includes([...Buffer.from(secret)].join()), secret);
        }
        for (const seed of [signing, holder]) assert.ok(!text.includes([...seed].join()));
    };
    /** La identidad guardada que se abre con esa contraseña. */
    const storedIdentity = async (password = PASSWORD, from = context): Promise<Identity | undefined> => {
        for (const { sealed } of (await storage(from)).local.identities ?? []) {
            const identity = await openIdentity(sealed, password);
            if (identity) return identity;
        }
    };
    const choosePassword = async (action: string) => {
        const opened = context.waitForEvent('page');
        await button(action).click();
        const wallet = await opened;
        await wallet.getByRole('heading', { name: 'Elige una contraseña' }).waitFor();
        await title('Elige la contraseña en tu cartera');
        return wallet;
    };
    const fillPassword = async (wallet: Page, password: string, repeated = password) => {
        await wallet.getByLabel('Contraseña').fill(password);
        await wallet.getByLabel('Repítela').fill(repeated);
        await wallet.getByRole('button', { name: 'Crear identidad' }).click();
    };
    /** Con quien ya se ha identificado en «Mi firma». */
    const createIdentity = async (action: string, password: string) => {
        const wallet = await choosePassword(action);
        await fillPassword(wallet, password);
        await wallet.getByRole('heading', { name: 'Tu identidad está lista' }).waitFor();
        await title('Tu identidad está lista');
        return wallet;
    };
    /** La cartera, abierta con una identidad. */
    const unlock = async (wallet: Page, idNumber: string, password: string) => {
        await wallet.getByLabel('DNI o NIE').fill(idNumber);
        await wallet.getByLabel('Contraseña').fill(password);
        await wallet.getByRole('button', { name: 'Abrir', exact: true }).click();
    };
    const lockWallet = () => context.serviceWorkers()[0].evaluate('chrome.storage.session.remove(["open", "until"])');
    const statusOf = async ({ certificate }: Pick<Identity, 'certificate'>): Promise<number> => {
        const client = createPublicClient({ transport: http(`${PUBLIC_URL}/comun/api/public/chain`) });
        const args = [BigInt(stringToHex(signingEntry(certificate)!.documentId))] as const;
        const contract = { address: DOCUMENT_REGISTRY, abi: documentRegistryAbi } as const;
        return client.readContract({ ...contract, functionName: 'statusOf', args });
    };
    const [UNKNOWN, ACTIVE, REVOKED] = [0, 1, 2];
    const reaches = async (signature: Identity, status: number) => {
        for (let i = 0; i < 40; i++) {
            if ((await statusOf(signature)) === status) return;
            await new Promise((resolve) => setTimeout(resolve, 250));
        }
        assert.fail(`the signature does not reach the status ${status}`);
    };

    step('sin identidad en la cartera no se pide nada', async () => {
        const home = await openWallet();
        await home.getByRole('heading', { name: 'Crea tu identidad' }).waitFor();
        await lookWallet(home, 'cartera-primera-vez', null);
        await home.close();

        await page.goto(`${SITE}/certificate`);
        await identify('Ana García');
        await button('Pedir certificado').click();
        await title('Primero crea tu identidad');
        await look('pedir-sin-identidad');
        await page.getByRole('link', { name: 'Crear mi identidad' }).click();
        await page.waitForURL(`${SITE}/signature`);
        assert.deepEqual(await env.query('SELECT count(*) FROM app_comun.certificate'), [{ count: '0' }]);
    });

    step('crea su identidad con una contraseña, y solo se guarda cifrada', async () => {
        await look('firma');
        await identify('Ana García', 'signature');
        await page.getByRole('heading', { name: 'Ana García López' }).waitFor();
        await look('firma-identificada');
        const wallet = await choosePassword('Crear mi identidad');
        await lookWallet(wallet, 'cartera-contrasena', null);
        await look('firma-esperando');
        await fillPassword(wallet, 'corta');
        await wallet.getByText('La contraseña tiene que tener 10 caracteres o más.').waitFor();
        await fillPassword(wallet, PASSWORD, 'otra contraseña');
        await wallet.getByText('Las dos contraseñas no son iguales').waitFor();
        await wallet.getByRole('button', { name: 'Cancelar' }).click();
        await title('No se ha creado');
        await look('firma-rechazada');
        assert.equal(await storedIdentity(), undefined);

        await button('Volver a intentarlo').click();
        const ready = await createIdentity('Crear mi identidad', PASSWORD);
        await lookWallet(ready, 'cartera-identidad-lista', null);
        await look('firma-creada');
        const closed = ready.waitForEvent('close');
        await ready.getByRole('button', { name: 'Ahora no' }).click();
        await closed;

        const identity = (await storedIdentity())!;
        const info = readPersonCertificate(identity.certificate)!;
        assert.deepEqual(info.subject, { idNumber: ANA, name: 'Ana García López' });
        assert.deepEqual(generateKeyPair(identity.signing).publicKey, info.publicKey);
        const { local, session } = await storage();
        assertUnreadable(local, identity, PASSWORD);
        // Abierta tampoco está la clave de la firma.
        for (const secret of [[...identity.signing].join(), PASSWORD])
            assert.ok(!JSON.stringify(session).includes(secret));

        const home = await openWallet();
        await home.getByRole('heading', { name: 'Ana García López' }).waitFor();
        await lookWallet(home, 'cartera-inicio', null);
        await home.close();
    });

    let firstCsv: string;
    step('la cartera confirma, la página descarga el PDF y la cartera no guarda nada', async () => {
        await page.goto(`${SITE}/certificate`);
        await look('pedir');
        await identify('Ana García');
        await page.getByRole('heading', { name: 'Ana García López' }).waitFor();
        await look('pedir-identificada');
        let wallet = await request();
        await lookWallet(wallet, 'cartera-pedir');
        await look('pedir-esperando');
        await wallet.getByRole('button', { name: 'Rechazar' }).click();
        await title('No se ha pedido');
        await look('pedir-rechazado');
        await button('Volver a pedirlo').click();

        wallet = await request();
        const downloaded = page.waitForEvent('download');
        await wallet.getByRole('button', { name: 'Confirmar' }).click();
        const file = await downloaded;
        assert.equal(file.suggestedFilename(), 'empadronamiento.pdf');
        assert.equal((await readFile(await file.path())).subarray(0, 5).toString(), '%PDF-');
        await title('Tu certificado está descargado');
        await look('pedir-descargado');
        assert.equal(wallet.isClosed(), true);
        firstCsv = parseCsv(await page.locator('main p.font-mono').innerText())!;
        assert.ok(firstCsv);

        const kept = await storage();
        assert.deepEqual(Object.keys(kept.local).sort(), ['device', 'identities']);
        assert.deepEqual(Object.keys(kept.session).sort(), ['open', 'until']);
        assert.ok(!JSON.stringify(kept).includes(firstCsv));
    });

    const makePdf = (text: string) =>
        new Promise<Buffer>((resolve) => {
            const doc = new PDFDocument();
            const chunks: Buffer[] = [];
            doc.on('data', (chunk: Buffer) => chunks.push(chunk)).on('end', () => resolve(Buffer.concat(chunks)));
            doc.text(text).end();
        });
    const choose = (target: Page, name: string, buffer: Buffer) =>
        target.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/pdf', buffer });
    let signedPdf: Buffer;
    /** Quien recibe el PDF, en otro navegador y sin cartera. */
    const verifyPdf = async (buffer: Buffer, expected: string) => {
        await page.goto('about:blank');
        await page.goto(`${SITE}/verify`);
        await choose(page, 'contrato-de-alquiler-firmado.pdf', buffer);
        await title(expected);
    };
    const openSigner = async () => {
        const home = await openWallet();
        const opened = context.waitForEvent('page');
        await home.getByRole('link', { name: 'Firmar un PDF' }).click();
        const tab = await opened;
        await home.close();
        return tab;
    };

    step('firma un PDF en la cartera, y solo sale de ella la huella de la firma', async () => {
        const tab = await openSigner();
        const requests: string[] = [];
        tab.on('request', (request) => requests.push(`${request.url()} ${request.postData() ?? ''}`));
        const see = (text: string) => tab.getByText(text).waitFor();
        const contract = await makePdf('Contrato de alquiler');
        await tab.getByRole('button', { name: 'Elegir PDF' }).waitFor();
        await look('firmar-elegir', tab);
        await choose(tab, 'nada.pdf', Buffer.from('hola'));
        await see('Ese archivo no es un PDF, o está dañado.');
        await look('firmar-no-pdf', tab);
        await choose(tab, 'contrato-de-alquiler.pdf', contract);
        await see('1 página · 1 KB');
        assert.match((await tab.getByRole('link', { name: 'Ver' }).getAttribute('href'))!, /^blob:chrome-extension:/);
        await look('firmar', tab);

        const sign = async (password: string) => {
            await tab.getByLabel('Contraseña').fill(password);
            await tab.getByRole('button', { name: 'Firmar y descargar' }).click();
        };
        await sign('otra contraseña');
        await see('Esa no es tu contraseña.');
        await look('firmar-otra-contrasena', tab);
        await context.route('**/timestamp', (route) => route.fulfill({ status: 503, json: {} }));
        await sign(PASSWORD);
        await see('No se ha podido poner la fecha');
        await look('firmar-sin-fecha', tab);
        await context.unroute('**/timestamp');
        await tab.getByRole('button', { name: 'Volver a intentarlo' }).click();
        const downloaded = tab.waitForEvent('download');
        await sign(PASSWORD);
        const file = await downloaded;
        assert.equal(file.suggestedFilename(), 'contrato-de-alquiler-firmado.pdf');
        signedPdf = await readFile(await file.path());
        await see('Se ha descargado contrato-de-alquiler-firmado.pdf');
        await look('firmar-hecho', tab);

        await tab.getByRole('button', { name: 'Firmar otro' }).click();
        await choose(tab, 'firmado.pdf', signedPdf);
        await see('Ese documento ya lleva una firma.');
        await tab.close();

        // Al sello va una huella; a la red, el identificador de la firma. Lo demás se queda aquí.
        const sent = requests.filter((request) => !/^(chrome-extension|blob|data):/.test(request));
        assert.ok(sent.some((request) => /\/timestamp \{"imprint":"[0-9a-f]{128}"\}$/.test(request)));
        for (const request of sent) assert.match(request, /\/(timestamp|chain) \{.{1,400}\}$/);
        for (const secret of [ANA, 'García', 'contrato', PASSWORD]) assert.ok(!sent.join().includes(secret), secret);
    });

    step('cualquiera comprueba quién firmó un PDF, y se rechaza si cambia un solo byte', async () => {
        [page, previous] = [previous, page];
        const sentBefore = sent.length;
        await verifyPdf(signedPdf, 'En preparación');
        await look('pdf-preparacion');
        const signature = (await storedIdentity())!;
        assert.equal(await statusOf(signature), UNKNOWN);
        await env.restartApi();
        await reaches(signature, ACTIVE);
        await button('Volver a comprobar').click();
        await title('Firma válida');
        await look('pdf-valido');
        const seen = await page.locator('main').innerText();
        for (const text of ['Ana García López', ANA]) assert.ok(seen.includes(text));
        assert.doesNotMatch(seen, /Después anuló/);

        const altered = Buffer.from(signedPdf);
        altered[altered.length >> 2] ^= 1;
        await verifyPdf(altered, 'El documento ha cambiado');
        await look('pdf-cambiado');
        await verifyPdf(Buffer.concat([signedPdf, Buffer.from('\n')]), 'El documento ha cambiado');
        await verifyPdf(await makePdf('Sin firmar'), 'Este PDF no está firmado');
        await look('pdf-sin-firma');
        const foreign = Buffer.concat([await makePdf('Otra'), Buffer.from('/ByteRange [ 0 1 2 3 ]')]);
        await verifyPdf(foreign, 'Aquí no se puede comprobar');
        await page.route('**/chain', (route) => route.abort());
        await verifyPdf(signedPdf, 'No se puede comprobar ahora');
        await page.unroute('**/chain');
        await page.goto(`${SITE}/verify`);
        await choose(page, 'nada.pdf', Buffer.from('hola'));
        await page.getByText('Ese archivo no es un PDF, o está dañado.').waitFor();
        // Ni el PDF ni quién lo firma salen del navegador.
        const requests = sent.slice(sentBefore).join('\n');
        for (const secret of ['%PDF', ANA, 'García', 'contrato']) assert.ok(!requests.includes(secret), secret);
        [page, previous] = [previous, page];
        // El certificado se registró a la vez que la firma.
        await check(firstCsv, ANA);
        await title('Empadronamiento confirmado');
    });

    step('se bloquea sola, y la página no consigue nada hasta que se abre', async () => {
        const wrong = 'El DNI o la contraseña no son correctos. Revísalos.';
        const home = await openWallet();
        await home.getByRole('button', { name: 'Bloquear' }).click();
        await home.getByRole('heading', { name: 'Abre tu cartera' }).waitFor();
        assertUnreadable(await storage(), (await storedIdentity())!, PASSWORD);
        await lookWallet(home, 'cartera-entrar', null);
        for (const [idNumber, password] of [
            [ANA, 'otra contraseña'],
            [OMAR, PASSWORD],
            ['nada', PASSWORD],
        ]) {
            await unlock(home, idNumber, password);
            await home.getByText(wrong).waitFor();
        }
        await lookWallet(home, 'cartera-entrar-mal', null);
        await home.getByRole('button', { name: 'He olvidado la contraseña' }).click();
        await home.getByRole('heading', { name: 'Vuelve a empezar con Cl@ve' }).waitFor();
        await lookWallet(home, 'cartera-olvidada', null);
        await home.getByRole('button', { name: 'Volver' }).click();
        await home.getByRole('button', { name: 'Añadir otra identidad' }).click();
        await home.getByRole('heading', { name: 'Añade otra identidad' }).waitFor();
        await lookWallet(home, 'cartera-otra', null);
        await home.getByRole('button', { name: 'Volver' }).click();
        // Como lo escribe una persona.
        await unlock(home, '99999999-r', PASSWORD);
        await home.getByRole('heading', { name: 'Ana García López' }).waitFor();

        // Pasados los 15 minutos, aunque la alarma no haya sonado.
        const [worker] = context.serviceWorkers();
        const alarm = await worker.evaluate<number>('chrome.alarms.get("lock").then((alarm) => alarm.scheduledTime)');
        assert.ok(Math.abs(alarm - Date.now() - 15 * 60_000) < 60_000);
        await worker.evaluate('chrome.storage.session.set({ until: Date.now() })');
        await home.reload();
        await home.getByRole('heading', { name: 'Abre tu cartera' }).waitFor();
        await home.close();

        await page.goto(`${SITE}/certificate`);
        await identify('Ana García');
        const opened = context.waitForEvent('page');
        await button('Pedir certificado').click();
        const wallet = await opened;
        await wallet.getByRole('heading', { name: 'Abre tu cartera para seguir' }).waitFor();
        assert.equal(await wallet.getByLabel('DNI o NIE').inputValue(), ANA);
        await lookWallet(wallet, 'cartera-pedir-bloqueada');
        await wallet.getByLabel('Contraseña').fill(PASSWORD);
        await wallet.getByRole('button', { name: 'Abrir' }).click();
        await wallet.getByRole('heading', { name: '¿Pedir este certificado?' }).waitFor();
        await wallet.getByRole('button', { name: 'Rechazar' }).click();
        await title('No se ha pedido');
    });

    const NEW_PASSWORD = 'otra contraseña larga';
    let exported: Buffer;
    const exportFrom = async (wallet: Page, password: string) => {
        await wallet.getByRole('heading', { name: 'Exporta tus certificados' }).waitFor();
        await wallet.getByLabel('Contraseña').fill('no es esta');
        await wallet.getByRole('button', { name: 'Exportar', exact: true }).click();
        await wallet.getByText('Esa no es tu contraseña.').waitFor();
        await wallet.getByLabel('Contraseña').fill(password);
        const downloaded = wallet.waitForEvent('download');
        await wallet.getByRole('button', { name: 'Exportar', exact: true }).click();
        const file = await downloaded;
        assert.match(file.suggestedFilename(), /^cartera-comun-\d{4}-\d\d-\d\d\.ide$/);
        await wallet.getByRole('heading', { name: 'Certificados exportados' }).waitFor();
        return readFile(await file.path());
    };

    step('cambia la contraseña, y la firma es la misma', async () => {
        const before = (await storedIdentity())!;
        const home = await openWallet();
        await home.getByRole('button', { name: 'Exportar certificados' }).click();
        await lookWallet(home, 'cartera-exportar', null);
        exported = await exportFrom(home, PASSWORD);
        assertUnreadable(JSON.parse(exported.toString()), before, PASSWORD);
        await lookWallet(home, 'cartera-exportada', null);
        await home.getByRole('button', { name: 'Volver a la cartera' }).click();

        await home.getByRole('button', { name: 'Cambiar la contraseña' }).click();
        await lookWallet(home, 'cartera-cambiar', null);
        const change = async (current: string, next: string, repeated = next) => {
            await home.getByLabel('Contraseña actual').fill(current);
            await home.getByLabel('Contraseña nueva').fill(next);
            await home.getByLabel('Repite la nueva').fill(repeated);
            await home.getByRole('button', { name: 'Cambiar la contraseña' }).click();
        };
        await change(PASSWORD, NEW_PASSWORD, PASSWORD);
        await home.getByText('Las dos contraseñas no son iguales').waitFor();
        await change('no es esta', NEW_PASSWORD);
        await home.getByText('Esa no es tu contraseña actual.').waitFor();
        await lookWallet(home, 'cartera-cambiar-mal', null);
        assert.deepEqual(await storedIdentity(), before);
        await change(PASSWORD, NEW_PASSWORD);
        await home.getByRole('heading', { name: 'Contraseña cambiada' }).waitFor();
        await lookWallet(home, 'cartera-cambiada', null);
        assert.equal(await storedIdentity(), undefined);
        assert.deepEqual(await storedIdentity(NEW_PASSWORD), before);
        await home.getByRole('button', { name: 'Ahora no' }).click();

        await home.getByRole('button', { name: 'Quitar de este ordenador' }).click();
        // Lo exportado se abre con la contraseña anterior: hay que exportar otra vez.
        await home.getByText('No has exportado tus certificados.').waitFor();
        await lookWallet(home, 'cartera-quitar', null);
        await home.getByRole('button', { name: 'Cancelar' }).click();
        // Los pasos siguientes usan la de siempre.
        await home.getByRole('button', { name: 'Cambiar la contraseña' }).click();
        await change(NEW_PASSWORD, PASSWORD);
        await home.getByRole('heading', { name: 'Contraseña cambiada' }).waitFor();
        await home.close();
    });

    step('se lleva a otro ordenador en un archivo, sin Cl@ve y con la misma firma', async () => {
        const [other, folder] = await install();
        try {
            const mine = (await storedIdentity())!;
            const tab = await openWallet(other);
            await folder.close();
            await tab.goto(tab.url().replace('index.html', 'index.html#import'));
            await tab.reload();
            const pick = (name: string, buffer: Buffer) =>
                tab.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
            const see = (name: string) => tab.getByRole('heading', { name }).waitFor();
            const open = async (idNumber: string, password: string) => {
                await tab.getByLabel('DNI o NIE').fill(idNumber);
                await tab.getByLabel('Contraseña').fill(password);
                await tab.getByRole('button', { name: 'Importar' }).click();
            };
            await see('Importa tus certificados');
            await look('importar', tab);
            const altered = JSON.parse(exported.toString());
            altered.box[200] ^= 1;
            for (const [file, idNumber, password] of [
                [exported, ANA, 'no es esta'],
                [exported, OMAR, PASSWORD],
                [Buffer.from(JSON.stringify(altered)), ANA, PASSWORD],
                [Buffer.from('hola'), ANA, PASSWORD],
            ] as const) {
                await pick('cartera-comun-2026-12-28.ide', file);
                await tab.getByText('cartera-comun-2026-12-28.ide').waitFor();
                if (password !== PASSWORD) await look('importar-abrir', tab);
                await open(idNumber, password);
                await see('No se ha podido abrir');
                if (password !== PASSWORD) await look('importar-mal', tab);
                await tab.getByRole('button', { name: 'Volver a intentarlo' }).click();
                await tab.getByRole('button', { name: 'Cambiar' }).click();
            }
            await other.route('**/chain', (route) => route.abort());
            await pick('cartera.ide', exported);
            await open(ANA, PASSWORD);
            await see('No se puede comprobar ahora');
            await look('importar-sin-red', tab);
            await other.unroute('**/chain');
            assert.deepEqual((await storage(other)).local.identities, undefined);
            await tab.getByRole('button', { name: 'Volver a intentarlo' }).click();
            await open(ANA, PASSWORD);
            await see('Identidad añadida');
            await look('importar-hecho', tab);
            assert.deepEqual(await storedIdentity(PASSWORD, other), mine);

            await tab.goto(tab.url().replace('#import', '#sign'));
            await tab.reload();
            await choose(tab, 'poder.pdf', await makePdf('Poder'));
            await tab.getByLabel('Contraseña').fill(PASSWORD);
            const downloaded = tab.waitForEvent('download');
            await tab.getByRole('button', { name: 'Firmar y descargar' }).click();
            const signed = await readFile(await (await downloaded).path());
            [page, previous] = [previous, page];
            await verifyPdf(signed, 'Firma válida');
            [page, previous] = [previous, page];

            // Y demuestra un certificado que pidió desde el primero.
            const link = await createLink();
            const holder = await other.newPage();
            await holder.goto(link);
            await holder.getByLabel('Código de tu certificado').fill(firstCsv);
            const opened = other.waitForEvent('page');
            await holder.getByRole('button', { name: 'Continuar' }).click();
            await (await opened).getByRole('button', { name: 'Demostrar' }).click();
            await holder.getByRole('heading', { name: 'Ya lo has demostrado' }).waitFor();
            await asVerifier(() => title('Empadronamiento confirmado'));

            await tab.goto(tab.url().replace('#sign', ''));
            await tab.reload();
            await tab.getByRole('button', { name: 'Quitar de este ordenador' }).click();
            // Viene de un archivo: no hace falta avisar de que se exporte.
            await tab.getByText('Tu firma no se anula.').waitFor();
            assert.equal((await storage(other)).local.identities![0].exported, true);
            await tab.getByRole('button', { name: 'Quitar', exact: true }).click();
            await see('Crea tu identidad');
            const { local, session } = await storage(other);
            assert.deepEqual([local.identities, session.open], [[], undefined]);
        } finally {
            await other.close();
        }
    });

    step('crear otra anula la anterior, y se anula sin la cartera', async () => {
        const first = (await storedIdentity())!;

        await page.goto(`${SITE}/signature`);
        await identify('Ana García', 'signature');
        await page.getByText('Activa desde el').waitFor();
        await look('firma-activa');
        await (await createIdentity('Empezar de nuevo', PASSWORD)).close();
        const second = (await storedIdentity())!;
        assert.notDeepEqual(second.signing, first.signing);
        // Estaba abierta: conserva lo que ya podía demostrar.
        assert.deepEqual(second.holder, first.holder);
        assert.equal(await statusOf(first), REVOKED);
        // Lo firmado antes sigue valiendo.
        [page, previous] = [previous, page];
        await verifyPdf(signedPdf, 'Firma válida');
        await page.getByRole('heading', { name: 'Después anuló su firma' }).waitFor();
        await look('pdf-anulada-despues');
        [page, previous] = [previous, page];
        await env.restartApi();
        await reaches(second, ACTIVE);

        // El otro navegador no tiene la cartera.
        [page, previous] = [previous, page];
        await page.goto(`${SITE}/signature`);
        await identify('Omar Benali', 'signature');
        await title('Te falta la cartera');
        await page.goto(`${SITE}/signature`);
        await identify('Ana García', 'signature');
        await button('Anular mi firma').click();
        const dialog = page.getByRole('dialog');
        await look('firma-anular');
        await dialog.getByRole('button', { name: 'Cancelar' }).click();
        await button('Anular mi firma').click();
        await dialog.getByRole('button', { name: 'Anular mi firma' }).click();
        await title('Has anulado tu firma');
        await look('firma-anulada');
        assert.equal(await statusOf(second), REVOKED);
        // La cartera se entera al abrirla.
        const tab = await openWallet();
        await tab.getByText('Tu firma está anulada').waitFor();
        await lookWallet(tab, 'cartera-anulada', null);
        await tab.goto(`${tab.url()}#sign`);
        await tab.reload();
        await tab.getByRole('heading', { name: 'No tienes una firma activa' }).waitFor();
        await look('firmar-sin-firma', tab);
        // Lo que exportó antes ya no sirve.
        await tab.goto(tab.url().replace('#sign', '#import'));
        await tab.reload();
        const ide = { name: 'cartera.ide', mimeType: 'application/octet-stream', buffer: exported };
        await tab.locator('input[type=file]').setInputFiles(ide);
        await tab.getByLabel('DNI o NIE').fill(ANA);
        await tab.getByLabel('Contraseña').fill(PASSWORD);
        await tab.getByRole('button', { name: 'Importar' }).click();
        await tab.getByRole('heading', { name: 'Este archivo ya no sirve' }).waitFor();
        await look('importar-anulada', tab);
        await tab.close();
        assert.deepEqual(await storedIdentity(), second);

        await page.route('**/issuer/signatures', (route) => route.fulfill({ status: 503, json: {} }));
        await page.goto(`${SITE}/signature`);
        await identify('Ana García', 'signature');
        await title('No se ha podido hacer');
        await look('firma-sin-respuesta');
        await page.unroute('**/issuer/signatures');
        [page, previous] = [previous, page];
    });

    step('sin identificarse no se pide nada', async () => {
        await page.goto(`${SITE}/certificate`);
        await identify('Cancelar');
        await title('No hemos podido comprobar quién eres');
        await look('pedir-sin-identificar');
        // Al recargar no se repite nada: el código ya no está en la dirección.
        await page.reload();
        await button('Identificarme con Cl@ve').waitFor();
        await page.route(`${CLAVE_API}/start`, (route) => route.abort());
        await button('Identificarme con Cl@ve').click();
        await title('Ahora no te puedes identificar');
        await look('pedir-sin-clave');
        await page.unroute(`${CLAVE_API}/start`);
        const [{ count }] = await env.query('SELECT count(*) FROM app_comun.certificate');
        assert.equal(count, '1');
    });

    const OMAR_PASSWORD = 'la contraseña de Omar';
    step('cada identidad tiene su contraseña, y una no pide por otra', async () => {
        await page.goto(`${SITE}/certificate`);
        await identify('Omar Benali');
        // La cartera está abierta con la de Ana.
        await button('Pedir certificado').click();
        await title('Primero crea tu identidad');
        await page.goto(`${SITE}/signature`);
        await identify('Omar Benali', 'signature');
        await (await createIdentity('Crear mi identidad', OMAR_PASSWORD)).close();
        const [ana, omar] = [(await storedIdentity())!, (await storedIdentity(OMAR_PASSWORD))!];
        assert.equal(readPersonCertificate(omar.certificate)!.subject.idNumber, OMAR);
        assert.notDeepEqual(omar.holder, ana.holder);

        const [{ count }] = await env.query('SELECT count(*) FROM app_comun.certificate');
        await page.goto(`${SITE}/certificate`);
        await identify('Ana García');
        const ask = async () => {
            const opened = context.waitForEvent('page');
            await button('Pedir certificado').click();
            const wallet = await opened;
            await wallet.getByRole('heading', { name: 'La cartera está abierta con otra identidad' }).waitFor();
            return wallet;
        };
        let wallet = await ask();
        await lookWallet(wallet, 'cartera-pedir-otra');
        await wallet.getByRole('button', { name: 'Cancelar' }).click();
        await page.getByText('La cartera estaba abierta con la identidad de otra persona.').waitFor();
        await look('pedir-otra-identidad');
        await button('Volver a intentarlo').click();
        wallet = await ask();
        await wallet.getByRole('button', { name: 'Cambiar de identidad' }).click();
        await wallet.getByLabel('Contraseña').fill(OMAR_PASSWORD);
        await wallet.getByRole('button', { name: 'Abrir' }).click();
        await wallet.getByText('El DNI o la contraseña no son correctos.').waitFor();
        await wallet.getByLabel('Contraseña').fill(PASSWORD);
        await wallet.getByRole('button', { name: 'Abrir' }).click();
        await wallet.getByRole('heading', { name: '¿Pedir este certificado?' }).waitFor();
        await wallet.close();
        await title('No se ha pedido');
        assert.deepEqual(await env.query('SELECT count(*) FROM app_comun.certificate'), [{ count }]);

        await lockWallet();
        const home = await openWallet();
        await unlock(home, OMAR, OMAR_PASSWORD);
        await home.getByRole('heading', { name: 'Omar Benali' }).waitFor();
        await home.close();
    });

    step('si se cancela en la página y se confirma en la cartera, el certificado no se pierde', async () => {
        await page.goto(`${SITE}/certificate`);
        await identify('Omar Benali');
        const wallet = await request();
        await button('Cancelar').click();
        await button('Pedir certificado').waitFor();
        await wallet.getByRole('button', { name: 'Confirmar' }).click();
        await title('Tu certificado está descargado');
    });

    step('entra cualquiera con su certificado, y no se guarda quién es', async () => {
        await page.goto(`${SITE}/signature`);
        await identify('Elena Ruiz', 'signature');
        await (await createIdentity('Crear mi identidad', 'la contraseña de Elena')).close();
        await page.goto(`${SITE}/certificate`);
        await identify('Elena Ruiz');
        await page.getByRole('heading', { name: 'Elena Ruiz Gómez' }).waitFor();
        await page.getByText('DNI 12345678Z').waitFor();
        const wallet = await request();
        await wallet.getByRole('button', { name: 'Confirmar' }).click();
        await title('Tu certificado está descargado');
        elena = parseCsv(await page.locator('main p.font-mono').innerText())!;

        const documentId = documentIdOf(elena);
        const kept = await env.query(`SELECT * FROM app_comun.certificate WHERE document_id = '${documentId}'`);
        assert.equal(kept.length, 1);
        assert.doesNotMatch(JSON.stringify(kept), /Elena|12345678Z|Inventada/);
    });

    step('la cartera de antes conserva la firma, y deja de guardar nada sin cifrar', async () => {
        const [old, folder] = await install();
        try {
            await folder.close();
            const mine = (await storedIdentity())!;
            const [holder, sealed] = [[...mine.holder], await seal(mine.signing, PASSWORD)];
            const legacy = { seed: holder, signature: { certificate: [...mine.certificate], seed: sealed } };
            await old.serviceWorkers()[0].evaluate(`chrome.storage.local.set(${JSON.stringify(legacy)})`);
            const home = await openWallet(old);
            await home.getByRole('heading', { name: 'Ahora tu cartera tiene contraseña' }).waitFor();
            await lookWallet(home, 'cartera-convertir', null);
            const open = async (password: string) => {
                await home.getByLabel('Contraseña de tu firma').fill(password);
                await home.getByRole('button', { name: 'Continuar' }).click();
            };
            await open('no es esta');
            await home.getByText('Esa no es la contraseña de tu firma.').waitFor();
            await open(PASSWORD);
            await home.getByRole('button', { name: 'Bloquear' }).waitFor();
            const { local } = await storage(old);
            assert.deepEqual(Object.keys(local).sort(), ['device', 'identities']);
            assertUnreadable(local, mine, PASSWORD);
            assert.deepEqual(await storedIdentity(PASSWORD, old), mine);
        } finally {
            await old.close();
        }
    });

    step('la cartera anterior pide actualizarse, sin llegar a emitir nada', async () => {
        const [{ count }] = await env.query('SELECT count(*) FROM app_comun.certificate');
        await previous.addInitScript('window.chrome ??= {}; window.comun = { receive: async () => "saved" }');
        await previous.goto(`${SITE}/certificate`);
        await previous.getByRole('heading', { name: 'Actualiza tu cartera' }).waitFor();
        [page, previous] = [previous, page];
        await look('pedir-actualizar');
        await page.getByRole('link', { name: 'Ver cómo se hace' }).click();
        await title('Instala la cartera');
        await look('instalar-anterior');
        [page, previous] = [previous, page];
        assert.deepEqual(await env.query('SELECT count(*) FROM app_comun.certificate'), [{ count }]);
    });

    step('la cartera se actualiza con un botón, en la carpeta que se le dijo una vez', async () => {
        const [installed, tab] = await install();
        try {
            await tab.getByRole('heading', { name: 'Elige la carpeta de la cartera' }).waitFor();
            await look('cartera-carpeta', tab);
            // Sin ventana no se puede elegir una carpeta: hace de ella una del propio navegador, que Chrome no ha cargado.
            await tab.evaluate(async () => {
                const folder = await navigator.storage.getDirectory();
                const assets = await folder.getDirectoryHandle('assets', { create: true });
                const manifest = await (await fetch('manifest.json')).text();
                for (const [parent, name, contents] of [
                    [folder, 'manifest.json', manifest],
                    [assets, 'old.js', ''],
                ] as const) {
                    const file = await (await parent.getFileHandle(name, { create: true })).createWritable();
                    await file.write(contents);
                    await file.close();
                }
            });
            await tab.evaluate('window.showDirectoryPicker = () => navigator.storage.getDirectory()');
            const list = () =>
                tab.evaluate(async () => {
                    const names: string[] = [];
                    const folder = await navigator.storage.getDirectory();
                    for await (const name of folder.keys()) if (name !== 'assets') names.push(name);
                    for await (const name of (await folder.getDirectoryHandle('assets')).keys())
                        names.push(`assets/${name}`);
                    return names.sort();
                });
            await tab.getByRole('button', { name: 'Elegir la carpeta' }).click();
            await tab.getByText('Esa no es la carpeta de la cartera').waitFor();
            await look('cartera-carpeta-otra', tab);
            assert.deepEqual(await list(), ['assets/old.js', 'manifest.json']);

            // A partir de aquí, como si la hubiera cargado de ahí.
            const loaded = `
                const original = fetch;
                window.fetch = async (url, options) =>
                    /\\/check-[^/]*$/.test(url) ? new Response('') : original(url, options);`;
            await installed.addInitScript(loaded);
            await tab.evaluate(loaded);
            await tab.getByRole('button', { name: 'Elegir la carpeta' }).click();
            await tab.getByRole('heading', { name: 'Todo listo' }).waitFor();
            await look('cartera-carpeta-elegida', tab);

            const manifest = JSON.parse(
                await readFile(join(import.meta.dirname, '../extension/dist/manifest.json'), 'utf8'),
            );
            const served = await (await fetch(`${SITE}/cartera-comun.json`)).json();
            assert.deepEqual(served, { version: manifest.version });
            await installed.route('**/cartera-comun.json', (route) => route.fulfill({ json: { version: '1.10.0' } }));
            await installed.route('**/cartera-comun.zip', (route) => route.abort());
            const home = await openWallet(installed);
            await home.getByRole('heading', { name: 'Hay una versión nueva' }).waitFor();
            await lookWallet(home, 'cartera-version-nueva', null);
            await home.getByRole('button', { name: 'Actualizar ahora' }).click();
            await home.getByRole('heading', { name: 'No se ha actualizado' }).waitFor();
            await lookWallet(home, 'cartera-sin-descargar', null);
            assert.deepEqual(await list(), ['assets/old.js', 'manifest.json']);

            await installed.unroute('**/cartera-comun.zip');
            // Al reiniciarse, Chrome cierra sus pestañas: se mira antes lo que ha escrito.
            await home.evaluate('chrome.runtime.reload = () => { document.title = "reloaded" }');
            await home.getByRole('button', { name: 'Volver a intentarlo' }).click();
            await home.waitForFunction(() => document.title === 'reloaded');
            await lookWallet(home, 'cartera-actualizando', null);
            const dist = join(import.meta.dirname, '../extension/dist');
            const built = await readdir(dist, { recursive: true, withFileTypes: true });
            assert.deepEqual(
                await list(),
                built
                    .filter((entry) => entry.isFile())
                    .map((entry) => join(entry.parentPath, entry.name).slice(dist.length + 1))
                    .sort(),
            );
            await home.reload();
            await home.getByRole('heading', { name: 'Cartera actualizada' }).waitFor();
            await lookWallet(home, 'cartera-actualizada', null);
        } finally {
            await installed.close();
        }
    });

    step('la página pide a la cartera que se actualice', async () => {
        const site = await previous.context().newPage();
        await site.addInitScript(
            'window.chrome ??= {}; window.comun = { version: 2, update: () => { document.title = "asked" } }',
        );
        await site.goto(`${SITE}/certificate`);
        await site.getByRole('button', { name: 'Actualizar la cartera' }).waitFor();
        await look('pedir-actualizar-boton', site);
        await site.getByRole('button', { name: 'Actualizar la cartera' }).click();
        await site.getByRole('button', { name: 'Actualizando…' }).waitFor();
        assert.equal(await site.title(), 'asked');
        await look('pedir-actualizando', site);
        await site.close();
    });

    /** Lo que hace quien comprueba, en su navegador: sin cartera. */
    const asVerifier = async (run: () => Promise<void>) => {
        [page, previous] = [previous, page];
        await run();
        [page, previous] = [previous, page];
    };
    const createLink = async () => {
        let link = '';
        await asVerifier(async () => {
            await page.goto('about:blank');
            await page.goto(`${SITE}/verify`);
            await button('Crear enlace').click();
            await title('Envía este enlace a la persona');
            link = await page.locator('main p.font-mono').innerText();
        });
        return link;
    };
    const present = async (code: string, locked = false) => {
        await page.getByLabel('Código de tu certificado').fill(code);
        const opened = context.waitForEvent('page');
        await button('Continuar').click();
        const wallet = await opened;
        if (locked) {
            await wallet.getByRole('heading', { name: 'Abre tu cartera para seguir' }).waitFor();
            await lookWallet(wallet, 'cartera-demostrar-bloqueada');
            await unlock(wallet, ANA, PASSWORD);
        }
        await wallet.getByRole('heading', { name: '¿Demostrar que estás en el padrón de Madrid?' }).waitFor();
        await title('Confírmalo en tu cartera');
        return wallet;
    };

    step('demuestra que está en el padrón sin dar el DNI, y quien comprueba no sabe quién es', async () => {
        await lockWallet();
        const { holder } = (await storedIdentity())!;
        // El lote acaba de salir: el siguiente tarda un minuto.
        await env.restartApi();
        const { csv, fields } = await issue(ANA, holder);
        const requests: string[] = [];
        for (const one of [page, previous]) {
            one.on('request', (request) => requests.push(`${request.url()} ${request.postData() ?? ''}`));
        }

        const link = await createLink();
        await asVerifier(() => look('comprobar-enlace'));
        await page.goto(link);
        await look('demostrar');
        await page.getByLabel('Código de tu certificado').fill('nada');
        await button('Continuar').click();
        await page.getByText('Ese código no está completo').waitFor();
        let wallet = await present(csv, true);
        await lookWallet(wallet, 'cartera-demostrar');
        await look('demostrar-esperando');
        await wallet.getByRole('button', { name: 'Rechazar' }).click();
        await title('No se ha enviado nada');
        await look('demostrar-rechazado');
        await button('Volver').click();
        wallet = await present(formatCsv(csv));
        await wallet.getByRole('button', { name: 'Demostrar' }).click();
        await title('Ya lo has demostrado');
        await look('demostrar-hecho');

        await asVerifier(async () => {
            await title('En preparación');
            await look('comprobar-enlace-preparacion');
            await register();
            await button('Volver a comprobar').click();
            await title('Empadronamiento confirmado');
            await look('comprobar-enlace-confirmado');
            const seen = await page.locator('main').innerText();
            assert.doesNotMatch(seen, /Ana|García|Calle/);
            for (const secret of [ANA, csv, formatCsv(csv)]) assert.ok(!seen.includes(secret));
        });
        const all = requests.join('\n').replace(/#\S*/g, '');
        const code = fields.find(({ key }) => key === 'dni_code')!.value;
        for (const secret of [ANA, csv, formatCsv(csv), code]) assert.ok(!all.includes(secret), 'a secret left');
    });

    step('un enlace usado, el certificado de otra cartera o una respuesta alterada no valen', async () => {
        const { holder } = (await storedIdentity())!;
        const [mine, other] = [(await issue(ANA, holder)).csv, (await issue(ANA)).csv];
        await register();
        const link = await createLink();
        await page.goto('about:blank');
        await page.goto(link);
        let wallet = await present(other);
        await wallet.getByRole('button', { name: 'Demostrar' }).click();
        await title('Ese certificado no es de esta cartera');
        await look('demostrar-otra-cartera');

        await asVerifier(async () => {
            await page.route('**/presentations/*', async (route) => {
                const response = await route.fetch();
                await route.fulfill({ response, body: (await response.text()).replace('Madrid', 'Getafe') });
            });
        });
        await button('Volver a escribirlo').click();
        wallet = await present(mine);
        await wallet.getByRole('button', { name: 'Demostrar' }).click();
        await title('Ya lo has demostrado');
        await asVerifier(async () => {
            await title('No se ha podido confirmar');
            await look('comprobar-enlace-alterado');
            await page.unroute('**/presentations/*');
            await page.route('**/presentations/*', (route) => route.fulfill({ status: 410, json: {} }));
            await button('Crear otro enlace').click();
            await title('El enlace ha caducado');
            await look('comprobar-enlace-caducado');
            await page.unroute('**/presentations/*');
        });

        await page.reload();
        await page.getByLabel('Código de tu certificado').fill(mine);
        await button('Continuar').click();
        await title('Este enlace ya no vale');
        await look('demostrar-caducado');
    });
});

describe('comprobar un certificado', () => {
    let ana: string;
    let omar: string;

    step('está en preparación hasta que la red lo registra', async () => {
        [ana, omar] = [(await issue(ANA)).csv, (await issue(OMAR)).csv];
        await check(ana, ANA);
        await title('En preparación');
        await look('preparacion');
        await env.restartApi();
        await page.getByRole('button', { name: 'Volver a comprobar' }).click();
        await title('Empadronamiento confirmado');
    });

    step('se confirma escribiendo el código y el DNI o NIE', async () => {
        await page.goto(SITE);
        await look('inicio');
        await page.goto(`${SITE}/verify`);
        await look('codigo');
        await page.getByLabel('Código de verificación').fill(formatCsv(ana).toLowerCase());
        await page.getByRole('button', { name: 'Comprobar', exact: true }).click();
        await title('¿De quién es el certificado?');
        await look('dni');
        await page.getByLabel('DNI o NIE de la persona').fill('99999999A');
        await page.getByRole('button', { name: 'Comprobar', exact: true }).click();
        await page.getByText('La letra no corresponde').waitFor();
        await look('dni-letra');
        await page.getByLabel('DNI o NIE de la persona').fill('99.999.999-r');
        await page.getByRole('button', { name: 'Comprobar', exact: true }).click();
        await title('Empadronamiento confirmado');
        await look('confirmado');
        assert.doesNotMatch(await page.locator('main').innerText(), /Ana|García|Calle/);
        await check(omar, OMAR);
        await title('Empadronamiento confirmado');
    });

    step('se sabe si lleva más de 3 años, sin ver desde cuándo', async () => {
        const answer = (text: string) => page.getByRole('heading', { name: text }).waitFor({ timeout: 60_000 });
        await check(omar, OMAR);
        await page.getByRole('button', { name: 'Comprobarlo' }).click();
        await answer('No consta que lleve más de 3 años');
        await look('residencia-no-consta');

        await check(ana, ANA);
        await page.route('**/residence', (route) => route.fulfill({ status: 503, json: {} }));
        await page.getByRole('button', { name: 'Comprobarlo' }).click();
        await answer('No se puede comprobar ahora');
        await look('residencia-sin-respuesta');
        await page.unroute('**/residence');
        // Sin el generador, que tarda en compilarse, no hay nada más que probar.
        if (!process.env.COMUN_PROVER) return;

        // Un «sí» del servidor no basta: la prueba la comprueba este navegador.
        const again = page.getByRole('button', { name: 'Volver a comprobar' });
        await page.route('**/residence', async (route) => {
            const response = await route.fetch();
            const body = await response.body();
            body[body.length >> 1] ^= 1;
            await route.fulfill({ response, body });
        });
        await again.click();
        await answer('Preparando la respuesta…');
        await look('residencia-esperando');
        await answer('No se puede comprobar ahora');
        await page.unroute('**/residence');
        await again.click();
        await answer('Sí, lleva más de 3 años');
        await look('residencia-si');
        assert.doesNotMatch(await page.locator('main').innerText(), /201\d/);
    });

    step('no coincide con el DNI de otra persona, ni si alguien cambia los datos', async () => {
        await check(ana, OMAR);
        await title('No coincide');
        await look('no-coincide');
        await page.route('**/disclosure', async (route) => {
            const response = await route.fetch();
            await route.fulfill({ response, body: (await response.text()).replace('Madrid', 'Getafe') });
        });
        await check(ana, ANA);
        await page.getByText('No te fíes de este certificado').waitFor();
        await look('alterado');
        await page.unroute('**/disclosure');
        await page.route('**/disclosure', (route) => route.fulfill({ status: 429, json: {} }));
        await check(ana, ANA);
        await title('Demasiados intentos');
        await look('bloqueado');
        await page.unroute('**/disclosure');
    });

    step('sin red, no se puede comprobar ahora', async () => {
        await check(ana, ANA);
        await title('Empadronamiento confirmado');
        await page.goto('about:blank');
        await page.goto(`${SITE}/verify#${ana}`);
        await page.getByLabel('DNI o NIE de la persona').fill(ANA);
        await env.stopChain();
        await page.getByRole('button', { name: 'Comprobar', exact: true }).click();
        await title('No se puede comprobar ahora');
        await look('sin-red');
        await env.startChain();
        await page.getByRole('button', { name: 'Volver a comprobar' }).click();
        await title('Empadronamiento confirmado');
    });

    step('tras cambiar la clave del organismo se siguen comprobando los de antes', async () => {
        await env.admin('marta', `/organisms/${ISSUER}/key`, {});
        await check(ana, ANA);
        await title('Empadronamiento confirmado');
    });

    step('la administración lo revoca con su código, y deja de valer', async () => {
        await enter('marta', '/certificates');
        const search = async (code: string) => {
            await page.getByLabel('Código de verificación').fill(code);
            await page.getByRole('button', { name: 'Buscar' }).click();
        };
        await search('nada');
        await page.getByText('Ese código no está completo').waitFor();
        await search(`${omar.slice(0, -1)}${omar.endsWith('0') ? '1' : '0'}`);
        await page.getByText(/no está completo|No está en el registro/).waitFor();
        await search(omar);
        await page.getByText('Vigente').waitFor();
        await look('admin-vigente');
        await page.getByRole('button', { name: 'Revocar certificado' }).click();
        await look('admin-revocar');
        await page.getByRole('dialog').getByRole('button', { name: 'Revocar' }).click();
        await page.getByText('Revocado el').waitFor();
        await look('admin-revocado');
        assert.equal(await page.getByRole('button', { name: 'Revocar certificado' }).count(), 0);
        await page.goto(`${SITE}/verify#${omar}`);
        await title('Revocado o caducado');
        await check(ana, ANA);
        await title('Empadronamiento confirmado');
    });

    step('quien no administra el registro no puede revocar', async () => {
        await enter('lucia', '/certificates');
        await page.getByText('Solo pueden entrar los administradores').waitFor();
        const path = `/certificates/${documentIdOf(ana)}/revocation`;
        await assert.rejects(env.admin('lucia', path, {}), /403/);
    });

    step('deja de valer cuando caduca', async () => {
        await env.forward(100);
        await page.goto('about:blank');
        await page.goto(`${SITE}/verify#${ana}`);
        await title('Revocado o caducado');
        await look('caducado');
    });

    step('en la red no hay nada personal', async () => {
        const blocks = Number(await env.rpc('eth_blockNumber'));
        const written: string[] = [];
        for (let number = 0; number <= blocks; number++) {
            const block = await env.rpc('eth_getBlockByNumber', [`0x${number.toString(16)}`, true]);
            written.push(...(block as { transactions: { input: string }[] }).transactions.map(({ input }) => input));
        }
        const chain = written.join('\n');
        const has = (text: string) => chain.includes(Buffer.from(text).toString('hex'));
        assert.ok(has(documentIdOf(ana)), 'the certificate should be there');
        const stored = await env.query("SELECT fields, encode(root, 'hex') AS root FROM app_comun.certificate");
        for (const { fields, root } of stored) {
            assert.ok(chain.includes(root));
            const data = (fields as { key: string; value: string; salt: string; leaf?: string }[]).map((field) => ({
                ...field,
                salt: new Uint8Array(Buffer.from(field.salt ?? '', 'base64')),
            }));
            const visible = data.filter(({ leaf }) => !leaf);
            const tree = data.map(({ key, value, salt, leaf }) =>
                leaf ? { key, leaf: new Uint8Array(Buffer.from(leaf, 'base64')) } : { key, value, salt },
            );
            // Todas las hojas, y los nodos de los caminos.
            const hashes = [
                ...tree.map((field) => ('leaf' in field ? field.leaf! : hide(field).leaf)),
                ...disclose(
                    tree,
                    visible.map(({ key }) => key),
                ).flatMap(({ path }) => path),
            ];
            for (const hash of hashes) assert.ok(!chain.includes(Buffer.from(hash).toString('hex')), 'a partial hash');
            for (const { key, value, salt } of visible) {
                // Son cortos o públicos: el municipio está en el nombre del organismo, y las fechas, en otros datos.
                if (['dni_code', 'holder_key'].includes(key)) assert.ok(!has(value), key);
                assert.ok(!chain.includes(Buffer.from(salt).toString('hex')), `${key} salt`);
            }
        }
        const signings = await env.query(
            "SELECT encode(root, 'hex') AS root, id_number FROM app_comun.signing_certificate",
        );
        for (const { root } of signings) assert.ok(chain.includes(root));
        // Las dos de Ana están anuladas. Las de Omar y Elena siguen, y su DNI hace falta para anularlas.
        const active = signings.filter(({ id_number }) => id_number !== null);
        assert.deepEqual([signings.length, active.length], [4, 2]);
        for (const { id_number } of active) assert.ok(!has(String(id_number)));
        assert.ok(!active.some(({ id_number }) => id_number === ANA));
        for (const text of ['Ana García López', 'Calle Mayor', 'Elena']) assert.ok(!has(text), text);
        for (const secret of [ana, omar, ANA, OMAR]) assert.ok(!has(secret));
    });

    step('ni el DNI ni el código salen del navegador, ni quedan en el servidor', () => {
        // A Cl@ve sí: allí se elige quién se es.
        const ours = sent.filter((request) => !request.startsWith(CLAVE_URL));
        assert.ok(ours.length > 0 && ours.length < sent.length);
        const all = [...ours, env.log('api'), env.log('web')].join('\n');
        for (const secret of [
            ANA,
            OMAR,
            ana,
            omar,
            elena,
            formatCsv(ana),
            '99999999',
            '12345678Z',
            'García',
            'Elena',
        ]) {
            // El # se queda en el navegador: Playwright lo enseña en la dirección de la página, y no se envía.
            const found = all.split('\n').find((line) => line.replace(/#\S*/g, '').includes(secret));
            assert.equal(found?.slice(0, 80), undefined, 'a secret left the browser');
        }
        assert.deepEqual(errors, []);
    });
});
