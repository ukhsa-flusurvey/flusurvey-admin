import { moduleRouters } from '@/extensions/routers';
import { getModule } from '@/lib/modules';
import { router } from '../init';
import { coreRouter } from './core';

// Every module router belongs to a module in extensions/registry.ts: throw as soon as this router loads.
for (const moduleId of Object.keys(moduleRouters)) {
    getModule(moduleId);
}

export const appRouter = router({
    core: coreRouter,
    /** The routers of the installed modules, by module ID (`extensions/routers.ts`). */
    ext: router(moduleRouters),
});

export type AppRouter = typeof appRouter;
