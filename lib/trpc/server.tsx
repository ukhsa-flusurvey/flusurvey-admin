import 'server-only';

import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import { createTRPCOptionsProxy, type TRPCQueryOptions } from '@trpc/tanstack-react-query';
import type { ReactNode } from 'react';
import { cache } from 'react';
import { createContext } from './context';
import { makeQueryClient } from './query-client';
import { createCallerFactory } from './init';
import { appRouter } from './routers/_app';

/** One query client per request. */
export const getQueryClient = cache(makeQueryClient);

/** One context per request, so permissions are fetched once per render. */
const getContext = cache(createContext);

/** Calls procedures directly from server components, e.g. `await caller.core.me()`. */
export const caller = createCallerFactory(appRouter)(getContext);

/** Query options for prefetching in server components; pair with `await prefetch(...)` and `HydrateClient`. */
export const trpc = createTRPCOptionsProxy({
    ctx: getContext,
    router: appRouter,
    queryClient: getQueryClient,
});

/** Passes the queries prefetched during this request on to client components below it. */
export function HydrateClient(props: { children: ReactNode }) {
    return <HydrationBoundary state={dehydrate(getQueryClient())}>{props.children}</HydrationBoundary>;
}

/** Loads a query on the server for `HydrateClient`; await it before rendering `HydrateClient`. Never throws. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function prefetch<T extends ReturnType<TRPCQueryOptions<any>>>(queryOptions: T) {
    const queryClient = getQueryClient();
    if (queryOptions.queryKey[1]?.type === 'infinite') {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await queryClient.prefetchInfiniteQuery(queryOptions as any);
    } else {
        await queryClient.prefetchQuery(queryOptions);
    }
}
