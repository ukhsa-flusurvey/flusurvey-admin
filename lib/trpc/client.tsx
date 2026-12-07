'use client';

import type { QueryClient } from '@tanstack/react-query';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTRPCClient, httpBatchLink } from '@trpc/client';
import { createTRPCContext } from '@trpc/tanstack-react-query';
import { useState, type ReactNode } from 'react';
import superjson from 'superjson';
import { makeQueryClient } from './query-client';
import type { AppRouter } from './routers/_app';

/** In client components: `const trpc = useTRPC(); useQuery(trpc.core.me.queryOptions())`. */
export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();

const getUrl = () => {
    // Client components only fetch from the browser; server components use `caller` from `./server`.
    const base = typeof window === 'undefined' ? `http://localhost:${process.env.PORT ?? 3000}` : '';
    return `${base}/api/trpc`;
}

let browserQueryClient: QueryClient | undefined;

function getQueryClient() {
    if (typeof window === 'undefined') {
        return makeQueryClient();
    }
    // Keep one client in the browser, also when React suspends during the first render.
    return (browserQueryClient ??= makeQueryClient());
}

export function TRPCReactProvider(props: { children: ReactNode }) {
    const queryClient = getQueryClient();
    const [trpcClient] = useState(() =>
        createTRPCClient<AppRouter>({
            links: [httpBatchLink({ transformer: superjson, url: getUrl() })],
        }),
    );
    return (
        <QueryClientProvider client={queryClient}>
            <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
                {props.children}
            </TRPCProvider>
        </QueryClientProvider>
    );
}
