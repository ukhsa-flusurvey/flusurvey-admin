import { auth } from "./auth"
import { ADMIN_ROUTES, AuthPages, PUBLIC_ROUTES } from "./routes";
import { checkModuleAccess, findModuleForPath } from "./lib/modules";


export default auth(async (req) => {
    const { nextUrl } = req;
    const isLoggedIn = !!req.auth?.user;
    const isAdmin = req.auth?.isAdmin;

    const isPublicRoute = PUBLIC_ROUTES.some((route) => {
        if (route.exact) {
            return route.path === nextUrl.pathname;
        }
        return nextUrl.pathname.startsWith(route.path);
    });

    const isAuthRoute = AuthPages.includes(nextUrl.pathname);

    if (process.env.NODE_ENV === 'development') {
        console.log("proxy", { path: nextUrl.pathname, login: isLoggedIn, isPublicRoute, isAuthRoute });
    }

    // Modules from extensions/registry.ts: public ones are open to everyone, the others are
    // checked below, before anything under their href renders.
    const mod = findModuleForPath(nextUrl.pathname);

    // A module's own rule wins over a public route that happens to share its prefix.
    if ((isPublicRoute && !mod) || mod?.requires === 'public') {
        return;
    }

    const isAdminRoute = ADMIN_ROUTES.some((route) => {
        if (route.exact) {
            return route.path === nextUrl.pathname;
        }
        return nextUrl.pathname.startsWith(route.path);
    });

    if (isAuthRoute) {
        if (isLoggedIn) {
            return Response.redirect(new URL('/', nextUrl));
        }
        return;
    }

    if (!isLoggedIn) {
        const redirectUrl = new URL(`/auth/login?callback=${nextUrl.pathname}`, nextUrl);
        return Response.redirect(redirectUrl);
    }

    if (isAdminRoute && !isAdmin) {
        return Response.redirect(new URL('/auth/admin-account-required', nextUrl));
    }

    if (mod) {
        const access = await checkModuleAccess(mod, req.auth?.CASEaccessToken);
        if (access === 'logged-out') {
            return Response.redirect(new URL(`/auth/login?callback=${nextUrl.pathname}`, nextUrl));
        }
        if (access === 'denied') {
            return Response.redirect(new URL('/auth/module-access-required', nextUrl));
        }
    }
})


export const config = {
    // '/tools/:path*' also covers module pages whose last segment contains a dot.
    matcher: ['/((?!.+\\.[\\w]+$|_next).*)', '/', '/(api|trpc)(.*)', '/tools/:path*'],
}
