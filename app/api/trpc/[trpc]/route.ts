import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { createContext } from '@/lib/trpc/context';
import { appRouter } from '@/lib/trpc/routers/_app';

const handler = (req: Request) =>
    fetchRequestHandler({
        endpoint: '/api/trpc',
        req,
        router: appRouter,
        createContext,
        // Answers hold the user's own data: never keep them in a browser or proxy cache.
        responseMeta: () => ({ headers: { 'cache-control': 'private, no-store' } }),
        onError({ error, path }) {
            if (error.code === 'INTERNAL_SERVER_ERROR') {
                console.error(`tRPC ${path ?? '<no path>'} failed:`, error);
            }
        },
    });

export { handler as GET, handler as POST };
