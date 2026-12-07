import { QueryClient } from '@tanstack/react-query';
import superjson from 'superjson';

export function makeQueryClient() {
    return new QueryClient({
        defaultOptions: {
            queries: {
                staleTime: 30 * 1000,
                retry: false,
            },
            // Only successful prefetches are passed on (the default): after a failed one, the browser
            // fetches again and gets the tRPC error with its code.
            dehydrate: {
                serializeData: superjson.serialize,
            },
            hydrate: {
                deserializeData: superjson.deserialize,
            },
        },
    });
}
