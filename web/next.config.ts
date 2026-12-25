import path from 'path';
import type { NextConfig } from 'next';

// Cracoa reenvía /comun a esta web: todo cuelga de ese prefijo, también sus assets (/comun/_next).
const nextConfig: NextConfig = {
    basePath: '/comun',
    output: 'standalone',
    // @comun/ui se publica como TSX: lo compila Next.
    transpilePackages: ['@comun/ui'],
    // Desde la raíz del workspace: el servidor queda en web/server.js.
    outputFileTracingRoot: path.join(import.meta.dirname, '..'),
};

export default nextConfig;
