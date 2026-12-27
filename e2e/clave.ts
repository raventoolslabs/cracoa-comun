// Un Cl@ve de mentira para los tests, la aceptación y el desarrollo (`pnpm clave`): el mismo protocolo que el de pruebas, con
// claves propias. Solo lo acepta quien tenga configurado su certificado.
import { execFileSync } from 'node:child_process';
import { randomUUID, X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { DOMParser } from '@xmldom/xmldom';
import { SignedXml } from 'xml-crypto';

const PEOPLE = {
    '99999999R': 'Ana García López',
    X0000000T: 'Omar Benali',
    '00000000T': 'Luis Pérez Sanz',
    // No está entre las personas del padrón ficticio, como quien entra con su certificado.
    '12345678Z': 'Elena Ruiz Gómez',
};
const PERSON = 'http://eidas.europa.eu/attributes/naturalperson';
const SUCCESS = 'urn:oasis:names:tc:SAML:2.0:status:Success';
const FAILED = 'urn:oasis:names:tc:SAML:2.0:status:Responder';
const RSA_SHA512 = 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha512';
const C14N = 'http://www.w3.org/2001/10/xml-exc-c14n#';
const ENVELOPED = 'http://www.w3.org/2000/09/xmldsig#enveloped-signature';

/** Las claves del proveedor y de la pasarela: se crean la primera vez. */
export const claveKeys = (dir: string) => {
    mkdirSync(dir, { recursive: true });
    const paths = [join(dir, 'provider.pem'), join(dir, 'gateway.pem')];
    for (const path of paths.filter((path) => !existsSync(path))) {
        const options = ['-newkey', 'rsa:2048', '-nodes', '-days', '3650', '-subj', '/CN=Clave simulada'];
        execFileSync('openssl', ['req', '-x509', ...options, '-keyout', path, '-out', `${path}.crt`], {
            stdio: 'pipe',
        });
        execFileSync('sh', ['-c', 'cat "$0.crt" >> "$0"', path]);
    }
    const [provider, gateway] = paths.map((path) => readFileSync(path, 'utf8'));
    return { provider, gateway, providerPath: paths[0], gatewayCertificatePath: `${paths[1]}.crt` };
};

export interface Answer {
    requestId: string;
    returnUrl: string;
    /** El origen de la pasarela. */
    issuer: string;
    /** Sin él, es la respuesta de quien cancela. */
    idNumber?: string;
    name?: string;
    level?: string;
    now?: Date;
}

/** Como las del Cl@ve de pruebas: el estado y la aserción, también si no se identifica a nadie. */
export const responseXml = ({
    requestId,
    returnUrl,
    issuer,
    idNumber,
    name = 'Nombre Apellido Apellido',
    level = 'substantial',
    now = new Date(),
}: Answer) => {
    const [start, end] = [now, new Date(now.getTime() + 15 * 60_000)].map((date) => date.toISOString());
    const id = () => `_${randomUUID()}`;
    const attribute = (name: string, value: string) =>
        `<saml2:Attribute Name="${name}"><saml2:AttributeValue>${value}</saml2:AttributeValue></saml2:Attribute>`;
    return [
        `<saml2p:Response xmlns:saml2p="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml2="urn:oasis:names:tc:SAML:2.0:assertion"`,
        ` ID="${id()}" InResponseTo="${requestId}" Destination="${returnUrl}" IssueInstant="${start}" Version="2.0">`,
        `<saml2:Issuer>${issuer}</saml2:Issuer>`,
        `<saml2p:Status><saml2p:StatusCode Value="${idNumber ? SUCCESS : FAILED}"/></saml2p:Status>`,
        `<saml2:Assertion ID="${id()}" IssueInstant="${start}" Version="2.0"><saml2:Issuer>${issuer}</saml2:Issuer>`,
        `<saml2:Subject><saml2:NameID>${idNumber ?? 'NotAvailable'}</saml2:NameID>`,
        `<saml2:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer">`,
        `<saml2:SubjectConfirmationData InResponseTo="${requestId}" NotOnOrAfter="${end}" Recipient="${returnUrl}"/>`,
        `</saml2:SubjectConfirmation></saml2:Subject>`,
        `<saml2:Conditions NotBefore="${start}" NotOnOrAfter="${end}"><saml2:AudienceRestriction>`,
        `<saml2:Audience>${returnUrl}</saml2:Audience></saml2:AudienceRestriction></saml2:Conditions>`,
        `<saml2:AuthnStatement AuthnInstant="${start}"><saml2:AuthnContext>`,
        `<saml2:AuthnContextClassRef>http://eidas.europa.eu/LoA/${level}</saml2:AuthnContextClassRef>`,
        `</saml2:AuthnContext></saml2:AuthnStatement><saml2:AttributeStatement>`,
        attribute('http://es.minhafp.clave/SelectedIdP', 'AFIRMA'),
        ...(idNumber
            ? [
                  attribute(`${PERSON}/PersonIdentifier`, idNumber),
                  attribute(`${PERSON}/CurrentGivenName`, name.split(' ')[0]),
                  attribute(`${PERSON}/CurrentFamilyName`, name.split(' ').slice(1).join(' ')),
              ]
            : []),
        `</saml2:AttributeStatement></saml2:Assertion></saml2p:Response>`,
    ].join('');
};

/** Firma el mensaje entero, como Cl@ve. `credentials`, PEM con la clave y su certificado, que va dentro. */
export const sign = (xml: string, credentials: string): string => {
    const signer = new SignedXml({
        privateKey: credentials,
        publicCert: new X509Certificate(credentials).toString(),
        signatureAlgorithm: RSA_SHA512,
        canonicalizationAlgorithm: C14N,
    });
    signer.addReference({
        xpath: '/*',
        transforms: [ENVELOPED, C14N],
        digestAlgorithm: 'http://www.w3.org/2001/04/xmlenc#sha512',
    });
    signer.computeSignature(xml, { location: { reference: '/*/*[local-name()="Issuer"]', action: 'after' } });
    return signer.getSignedXml();
};

const base64 = (xml: string) => Buffer.from(xml).toString('base64');

/** Lo que se lee de una petición; falla si no la firma el proveedor. */
export const readRequest = (message: string, provider: string) => {
    const xml = Buffer.from(message, 'base64').toString();
    const root = new DOMParser().parseFromString(xml, 'text/xml').documentElement;
    const verifier = new SignedXml({ publicCert: new X509Certificate(provider).toString() });
    verifier.loadSignature(root.getElementsByTagNameNS('http://www.w3.org/2000/09/xmldsig#', 'Signature')[0]);
    if (!verifier.checkSignature(xml)) throw new Error('The request is not signed by the provider');
    return { requestId: root.getAttribute('ID')!, returnUrl: root.getAttribute('AssertionConsumerServiceURL')! };
};

const page = (body: string) =>
    `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Cl@ve simulado</title><body><h1>Cl@ve simulado</h1><p>Para pruebas, sin validez legal. ¿Quién eres?</p>${body}`;

/** El servidor que enseña a quién elegir y devuelve su respuesta firmada. */
export const claveServer = (port: number, { provider, gateway }: { provider: string; gateway: string }) => {
    const issuer = `http://localhost:${port}`;
    const server = createServer(async (request, response) => {
        // El icono que pide el navegador.
        if (request.method !== 'POST') return response.writeHead(405).end();
        const html = (status: number, body: string) =>
            response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' }).end(page(body));
        let text = '';
        for await (const chunk of request) text += chunk;
        const form = new URLSearchParams(text);
        try {
            const { requestId, returnUrl } = readRequest(form.get('SAMLRequest') ?? '', provider);
            const who = form.get('who');
            // Lo que llega son base64 y códigos propios: no hay nada que escapar.
            const fields = (values: Record<string, string>) =>
                Object.entries(values)
                    .map(([name, value]) => `<input type="hidden" name="${name}" value="${value}">`)
                    .join('');
            const relay = form.get('RelayState')!.replace(/[^\w-]/g, '');
            if (who === null) {
                const options = [...Object.entries(PEOPLE), ['', 'Cancelar']];
                const buttons = options.map(
                    ([id, name]) => `<p><button name="who" value="${id}">${name} ${id}</button></p>`,
                );
                const again = fields({
                    SAMLRequest: base64(Buffer.from(form.get('SAMLRequest')!, 'base64').toString()),
                    RelayState: relay,
                });
                return html(200, `<form method="post">${again}${buttons.join('')}</form>`);
            }
            const found = Object.entries(PEOPLE).find(([idNumber]) => idNumber === who);
            const answer = responseXml({ requestId, returnUrl, issuer, idNumber: found?.[0], name: found?.[1] });
            const values = fields({ SAMLResponse: base64(sign(answer, gateway)), RelayState: relay });
            html(
                200,
                `<form method="post" action="${returnUrl}">${values}</form><script>document.forms[0].submit()</script>`,
            );
        } catch (error) {
            html(400, `<p>${(error as Error).name}</p>`);
        }
    });
    return server.listen(port, '127.0.0.1');
};

if (process.argv[1] === import.meta.filename) {
    const port = Number(process.argv[2] ?? 6304);
    const keys = claveKeys(join(import.meta.dirname, '../.clave'));
    claveServer(port, keys);
    console.log(`Cl@ve simulado. En .env:
COMUN_CLAVE_URL=http://localhost:${port}/Proxy2/ServiceProvider
COMUN_CLAVE_PROVIDER=simulado
COMUN_CLAVE_KEY=${keys.providerPath}
COMUN_CLAVE_CERT=${keys.gatewayCertificatePath}`);
}
