import { createPrivateKey, X509Certificate } from 'node:crypto';
import { parseIdNumber } from '@comun/core/disclosure';
import { type Profile, SAML, ValidateInResponseTo } from '@node-saml/node-saml';
import { DOMParser } from '@xmldom/xmldom';
import type { IdentityProvider, IdentityRequest } from '../../app/ports/identity-provider.port.js';
import { IDENTIFICATION_SECONDS } from '../../app/config.js';
import type { Person } from '../../domain/entities/certificate.js';
import { IdentificationError } from '../../domain/errors.js';

export interface ClaveOptions {
    /** La pasarela. Su origen es también el emisor de las respuestas. */
    url: string;
    /** El proveedor de servicio dado de alta en Cl@ve: NIF_DIR3. */
    provider: string;
    /** PEM con la clave privada y el certificado de ese proveedor. */
    credentials: string;
    /** PEM con el certificado con el que firma la pasarela. El que venga dentro de una respuesta no cuenta. */
    gatewayCertificate: string;
    /** Adónde vuelve la respuesta. Cl@ve la pone también como audiencia. */
    returnUrl: string;
}

const PERSON = 'http://eidas.europa.eu/attributes/naturalperson';
const PERSON_IDENTIFIER = `${PERSON}/PersonIdentifier`;
// Clave permanente, ciudadanos de la UE y Cl@ve Móvil: solo se entra con certificado.
const HIDDEN_METHODS = ['GISSIdP', 'EIDASIdP', 'CLVMOVILIdP'];
const LEVELS = ['http://eidas.europa.eu/LoA/substantial', 'http://eidas.europa.eu/LoA/high'];
const PROTOCOL = 'urn:oasis:names:tc:SAML:2.0:protocol';
const ASSERTION = 'urn:oasis:names:tc:SAML:2.0:assertion';
const EIDAS = 'http://eidas.europa.eu/saml-extensions';
const SUCCESS = 'urn:oasis:names:tc:SAML:2.0:status:Success';

const requestedAttribute = (name: string, required: boolean) => ({
    '@FriendlyName': name.split('/').at(-1),
    '@Name': name,
    '@NameFormat': 'urn:oasis:names:tc:SAML:2.0:attrname-format:uri',
    '@isRequired': String(required),
});

const rootOf = (xml = '') => new DOMParser().parseFromString(xml, 'text/xml').documentElement;
const childOf = (parent: Element | undefined, namespace: string, name: string) =>
    (Array.from(parent?.childNodes ?? []) as Element[]).find(
        (node) => node.namespaceURI === namespace && node.localName === name,
    );

/** Cl@ve 2: SAML 2.0 con el perfil de eIDAS. Las firmas y el cifrado del XML los lleva node-saml. */
export class ClaveAdapter implements IdentityProvider {
    private readonly saml: (request?: { id: string }) => SAML;

    constructor(private readonly options: ClaveOptions) {
        const { url, provider, returnUrl, credentials } = options;
        // Se leen ya: un fichero equivocado se nota al arrancar.
        const privateKey = createPrivateKey(credentials).export({ type: 'pkcs8', format: 'pem' }) as string;
        const publicCert = new X509Certificate(credentials).toString();
        const idpCert = new X509Certificate(options.gatewayCertificate).toString();

        this.saml = (request) =>
            new SAML({
                entryPoint: url,
                issuer: returnUrl,
                callbackUrl: returnUrl,
                // Detrás del punto y coma, el nombre de la aplicación.
                providerName: `${provider};Comun`,
                privateKey,
                publicCert,
                decryptionPvk: privateKey,
                signatureAlgorithm: 'sha512',
                digestAlgorithm: 'sha512',
                skipRequestCompression: true,
                forceAuthn: true,
                identifierFormat: 'urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified',
                authnContext: [LEVELS[0]],
                racComparison: 'minimum',
                // Cl@ve siempre devuelve lo mismo, pero sin pedir ningún dato da error.
                samlAuthnRequestExtensions: {
                    'eidas:SPType': { '@xmlns:eidas': EIDAS, '#text': 'public' },
                    'eidas:RequestedAttributes': {
                        '@xmlns:eidas': EIDAS,
                        'eidas:RequestedAttribute': [
                            requestedAttribute(PERSON_IDENTIFIER, true),
                            ...HIDDEN_METHODS.map((name) =>
                                requestedAttribute(`http://es.minhafp.clave/${name}`, false),
                            ),
                        ],
                    },
                },
                idpCert,
                idpIssuer: new URL(url).origin,
                audience: returnUrl,
                // Cl@ve firma la respuesta entera y no la aserción.
                wantAuthnResponseSigned: true,
                wantAssertionsSigned: false,
                acceptedClockSkewMs: 30_000,
                // Solo vale la petición a la que se espera respuesta. Que no se repita ni caduque lo lleva quien la guarda.
                validateInResponseTo: ValidateInResponseTo.always,
                requestIdExpirationPeriodMs: IDENTIFICATION_SECONDS * 1000,
                cacheProvider: {
                    saveAsync: async () => null,
                    getAsync: async (id) => (id === request?.id ? new Date().toISOString() : null),
                    removeAsync: async (id) => id,
                },
            });
    }

    async request(): Promise<IdentityRequest> {
        const { SAMLRequest } = await this.saml().getAuthorizeMessageAsync('');
        const message = String(SAMLRequest);
        const id = rootOf(Buffer.from(message, 'base64').toString()).getAttribute('ID')!;
        return { id, url: this.options.url, message };
    }

    async identify(response: string, requestId: string): Promise<Person> {
        const reject = (reason: string) => new IdentificationError(reason);
        let profile: Profile | null;
        try {
            ({ profile } = await this.saml({ id: requestId }).validatePostResponseAsync({ SAMLResponse: response }));
        } catch (error) {
            // Sin el detalle: el XML lleva los datos de la persona.
            throw reject(`Invalid response (${(error as Error).name})`);
        }

        // Si la persona cancela o falla, Cl@ve también firma una aserción, y para node-saml es buena.
        const status = childOf(rootOf(profile?.getSamlResponseXml?.()), PROTOCOL, 'Status');
        const code = childOf(status, PROTOCOL, 'StatusCode')?.getAttribute('Value');
        if (code !== SUCCESS) throw reject('Cl@ve did not identify anyone');

        const assertion = rootOf(profile?.getAssertionXml?.());
        const level = assertion.getElementsByTagNameNS(ASSERTION, 'AuthnContextClassRef')[0]?.textContent?.trim();
        if (!LEVELS.includes(level ?? '')) throw reject('The assurance level is too low');

        const attributes = profile?.attributes as Record<string, unknown> | undefined;
        const read = (name: string) =>
            String(attributes?.[name] ?? '')
                .replace(/[\s\p{Cc}]+/gu, ' ')
                .trim();
        const idNumber = parseIdNumber(read(PERSON_IDENTIFIER));
        if (!idNumber) throw reject('No DNI or NIE');
        const name = `${read(`${PERSON}/CurrentGivenName`)} ${read(`${PERSON}/CurrentFamilyName`)}`.trim();
        if (!name) throw reject('No name');
        return { idNumber, name };
    }
}
