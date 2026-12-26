import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { AnnouncementRepository } from '../../app/ports/announcement.repository.js';
import { Chain } from '../../app/ports/chain.port.js';
import { registryView } from '../../app/use-cases/registry/get-registry.handler.js';
import { APP_NAME, APP_SLUG } from '../../app/config.js';
import { isoDay, numberOf } from '../../domain/entities/announcement.js';

const text = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value) }] });
const annotations = { readOnlyHint: true };

// Lo que el agente de Cracoa puede hacer en la app. Solo lectura, y solo de lo que ya es público: su token no dice si
// quien conversa administra el registro, y una firma la da una persona en la pantalla. Un servidor por petición.
export const handleMcp = async (
    request: Request,
    deps: { chain: Chain; announcements: AnnouncementRepository; adminOrganization: string },
): Promise<Response> => {
    const server = new McpServer(
        { name: APP_SLUG, version: '0.1.0' },
        {
            instructions:
                `Herramientas de ${APP_NAME}, un piloto con organismos simulados y sin validez legal: quién puede emitir ` +
                'documentos, quién lo certifica y los anuncios del boletín. Los cambios se hacen y se firman en la web.',
        },
    );

    server.registerTool(
        'get_registry',
        {
            description:
                'Los organismos y las entidades certificadoras del registro, con el estado y la huella de sus claves',
            inputSchema: {},
            annotations,
        },
        async () => text(registryView(await deps.chain.registry())),
    );
    server.registerTool(
        'list_announcements',
        {
            description: 'Los anuncios del boletín, del más reciente al más antiguo, con su código de verificación',
            inputSchema: {},
            annotations,
        },
        async () =>
            text(
                (await deps.announcements.list(deps.adminOrganization)).map((announcement) => ({
                    number: numberOf(announcement),
                    publishedOn: isoDay(announcement.capturedOn),
                    title: announcement.title,
                    body: announcement.body,
                    csv: announcement.csv,
                    timestampConfirmed: announcement.anchoredAt !== null,
                })),
            ),
    );

    const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
    });
    await server.connect(transport);

    return transport.handleRequest(request);
};
