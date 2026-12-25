import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { ItemRepository } from '../../app/ports/item.repository.js';
import { CreateItemHandler } from '../../app/use-cases/items/create-item.handler.js';
import { ListItemsHandler } from '../../app/use-cases/items/list-items.handler.js';
import { APP_NAME, APP_SLUG } from '../../app/config.js';
import { Caller, ITEM_NOTES_MAX, ITEM_TITLE_MAX } from '../../domain/entities/item.js';

const text = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value) }] });

// Lo que el agente de Cracoa puede hacer en la app, con los mismos casos de uso que la API y en nombre de quien
// conversa. Lo marcado readOnlyHint se ejecuta al momento; lo demás, Cracoa lo propone y el usuario lo confirma.
// Sin sesión: un servidor por petición.
export const handleMcp = async (request: Request, caller: Caller, items: ItemRepository): Promise<Response> => {
    const list = new ListItemsHandler(items);
    const create = new CreateItemHandler(items);
    const server = new McpServer(
        { name: APP_SLUG, version: '0.1.0' },
        { instructions: `Herramientas de ${APP_NAME}: los items de la organización, cada uno con título y notas.` },
    );

    server.registerTool(
        'list_items',
        {
            description: 'Lista los items de la organización, del más reciente al más antiguo',
            inputSchema: {},
            annotations: { readOnlyHint: true },
        },
        async () => text(await list.execute(caller)),
    );
    server.registerTool(
        'create_item',
        {
            description: 'Crea un item',
            inputSchema: {
                title: z.string().min(1).max(ITEM_TITLE_MAX),
                notes: z.string().max(ITEM_NOTES_MAX).optional(),
            },
        },
        async (args) => text(await create.execute(caller, args)),
    );

    const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
    });
    await server.connect(transport);

    return transport.handleRequest(request);
};
