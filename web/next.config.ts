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
    // OpenID4VCI pide los metadatos del emisor entre el dominio y la ruta de su identificador, fuera de /comun.
    // Redirige porque Next no reescribe hacia dentro desde fuera del basePath.
    redirects: async () => [
        {
            source: '/.well-known/:document(openid-credential-issuer|oauth-authorization-server)/comun/api/public/issuer',
            destination: '/comun/api/public/issuer/:document',
            basePath: false,
            permanent: false,
        },
    ],
};

export default nextConfig;
