// La zona pública (COMUN_PUBLIC_URL) es esta misma web en otro dominio, sin sesión de Cracoa: allí solo existe lo que
// cuelga de /public y de /api/public. Las rutas, sin el basePath.

export const isPublicHost = (host: string | null, publicUrl: string | undefined): boolean =>
    // URL iguala mayúsculas y quita el puerto.
    Boolean(host && publicUrl) && URL.parse(`http://${host}`)?.hostname === new URL(publicUrl!).hostname;

/** La ruta que se sirve en el dominio público, o null si allí no existe. */
export const publicPath = (pathname: string): string | null => {
    if (pathname === '/') return '/public';
    if (pathname === '/icon.svg' || pathname === '/public') return pathname;
    return pathname.startsWith('/public/') || pathname.startsWith('/api/public/') ? pathname : null;
};
