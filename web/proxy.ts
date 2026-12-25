import { NextResponse, type NextRequest } from 'next/server';

// /api es de Cracoa: la API de la app va por /comun/api/*, que se reenvía al backend. Con la cookie de la sesión de
// Cracoa, que llega porque es el mismo dominio.
export function proxy(request: NextRequest) {
    const { pathname, search } = request.nextUrl;

    return NextResponse.rewrite(new URL(`${pathname}${search}`, process.env.API_URL || 'http://localhost:6303'));
}

export const config = { matcher: '/api/:path*' };
