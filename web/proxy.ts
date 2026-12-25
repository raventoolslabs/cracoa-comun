import { NextResponse, type NextRequest } from 'next/server';
import { isPublicHost, publicPath } from './public-zone';

export function proxy(request: NextRequest) {
    const { pathname, search } = request.nextUrl;

    if (isPublicHost(request.headers.get('host'), process.env.COMUN_PUBLIC_URL)) {
        const path = publicPath(pathname);
        if (!path) return new NextResponse('Página no encontrada', { status: 404 });
        if (path !== pathname) {
            const url = request.nextUrl.clone();
            url.pathname = path;
            return NextResponse.rewrite(url);
        }
    }

    // /api es de Cracoa: la API de la app va por /comun/api/*, que se reenvía al backend. Con la cookie de la sesión de
    // Cracoa, que llega porque es el mismo dominio.
    if (pathname.startsWith('/api/')) {
        return NextResponse.rewrite(new URL(`${pathname}${search}`, process.env.API_URL || 'http://localhost:6303'));
    }

    return NextResponse.next();
}

// Todo menos los assets compilados. La raíz va aparte: con basePath, el patrón no la incluye.
export const config = { matcher: ['/', '/((?!_next/static/).*)'] };
