// Copia las ABI de Foundry a @comun/core, que es de donde las toman el backend y la web (pnpm contracts:abi).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const constants = ['TrustRegistry', 'DocumentRegistry'].map((name) => {
    const { abi } = JSON.parse(readFileSync(join(import.meta.dirname, 'out', `${name}.sol`, `${name}.json`), 'utf8'));
    const items = abi.map((item: unknown) => `    ${JSON.stringify(item)},\n`).join('');
    return `// prettier-ignore\nexport const ${name[0].toLowerCase()}${name.slice(1)}Abi = [\n${items}] as const;\n`;
});

writeFileSync(
    join(import.meta.dirname, '..', 'packages', 'core', 'src', 'abi.ts'),
    `// Generado por contracts/abi.ts: no se edita a mano.\n\n${constants.join('\n')}`,
);
