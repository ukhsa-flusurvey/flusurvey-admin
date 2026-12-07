import NextAuth from 'next-auth';
import 'next-auth';
import 'next-auth/jwt';
import type { JWT } from 'next-auth/jwt';

import { Provider } from "next-auth/providers"
import AzureADProvider from "next-auth/providers/microsoft-entra-id";
import Credentials from "next-auth/providers/credentials";
import { extendSessionRequest, getRenewTokenRequest, signInWithIdPRequest } from "./utils/server/api";
import { RenewAzureToken } from "./utils/auth";
import { DEV_LOGIN_PROVIDER_ID, devLoginSub, findDevLoginUser, isDevLoginEnabled, isEntraLoginEnabled } from "./utils/dev-login";


const MsEntraIDProvider = AzureADProvider({
    id: "ms-entra-id",
    name: "Management User Azure AD",
    clientId: process.env.AZURE_AD_CLIENT_ID,
    clientSecret: process.env.AZURE_AD_CLIENT_SECRET,
    issuer: process.env.MS_ENTRA_ISSUER || '',
    authorization: { params: { scope: "openid email profile offline_access" } },
    profile: (profile) => {
        return {
            sub: profile.sub,
            name: profile.name,
            roles: profile.roles,
            email: profile.email,
        }
    }
})


// Local login with email and password, only when DEV_LOGIN_USERS is set (see utils/dev-login.ts).
const DevLoginProvider = Credentials({
    id: DEV_LOGIN_PROVIDER_ID,
    name: "Development login",
    credentials: {
        email: { label: "Email" },
        password: { label: "Password", type: "password" },
    },
    authorize: (credentials) => {
        const devUser = findDevLoginUser(String(credentials?.email ?? ''));
        if (!devUser || devUser.password !== credentials?.password) {
            return null;
        }
        return {
            id: devLoginSub(devUser.email),
            sub: devLoginSub(devUser.email),
            name: devUser.name || devUser.email,
            email: devUser.email,
            roles: devUser.roles ?? [],
        }
    }
})

const providers: Provider[] = isEntraLoginEnabled() ? [MsEntraIDProvider] : [];

if (isDevLoginEnabled()) {
    console.warn('DEV_LOGIN_USERS is set: login with email and password is on. Never set it in a deployment.');
    providers.push(DevLoginProvider);
}

const setCASEToken = (token: JWT, response: Awaited<ReturnType<typeof signInWithIdPRequest>>) => {
    token.CASESessionID = response.sessionID
    token.CASEaccessToken = response.accessToken
    token.expiresAt = response.expiresAt
    token.renewSessionAt = Math.floor((response.expiresAt + (Date.now() / 1000)) / 2)
    token.isAdmin = response.isAdmin
}

export const {
    handlers: { GET, POST },
    auth,
    signIn,
    signOut
} = NextAuth({
    providers: providers,
    trustHost: true,
    basePath: '/api/auth',
    session: {
        strategy: "jwt",
    },
    cookies: {
        sessionToken: {
            name: 'case-admin-session'
        }
    },
    pages: {
        signIn: '/auth/login',
    },
    callbacks: {
        async jwt({ token, user, account }) {
            if (account) {
                token.provider = account.provider;
                if (account.provider === 'ms-entra-id' || account.provider === DEV_LOGIN_PROVIDER_ID) {
                    if (!user.sub) {
                        return {
                            error: 'LoginFailed' as const
                        }
                    }

                    try {
                        const response = await signInWithIdPRequest({
                            instanceId: process.env.INSTANCE_ID ? process.env.INSTANCE_ID : 'default',
                            sub: user.sub,
                            name: user.name || undefined,
                            email: user.email || undefined,
                            imageURL: user.image || undefined,
                            provider: account.provider,
                            roles: user.roles,
                            renewToken: account.refresh_token
                        })
                        setCASEToken(token, response)
                    } catch (e) {
                        console.error(e)
                        if (account.provider === DEV_LOGIN_PROVIDER_ID) {
                            // Fail the sign-in itself, so no session cookie is issued and the form can be retried.
                            throw new Error('The management API did not accept the login');
                        }
                        return {
                            error: 'LoginFailed' as const
                        }
                    }
                    token.user = {
                        name: user.name,
                        email: user.email,
                        image: user.image
                    }
                    return token
                }
            } else if (token.provider === DEV_LOGIN_PROVIDER_ID && !findDevLoginUser(token.email ?? '')) {
                // The user was removed from DEV_LOGIN_USERS, or the development login was turned off: end the session.
                return null
            } else if (token.renewSessionAt !== undefined && Date.now() > token.renewSessionAt * 1000) {
                if (token.provider === 'ms-entra-id') {
                    console.log('refreshing token');

                    if (!token.CASEaccessToken || !token.CASESessionID) {
                        console.log(token)
                        console.error('No token or session id found')
                        return {
                            ...token,
                            error: 'RefreshAccessTokenError' as const,
                        }
                    }

                    // get refresh token from CASE session
                    try {
                        const resp = await getRenewTokenRequest(token.CASEaccessToken, token.CASESessionID)

                        if (!resp.renewToken) {
                            return token;
                        }

                        // renew token by azure ad
                        const refreshTokenResp = await RenewAzureToken(resp.renewToken);
                        const newRenewToken = refreshTokenResp.refresh_token;

                        if (!newRenewToken) {
                            return token;
                        }

                        // get new JWT from CASE backend
                        const newTokenResp = await extendSessionRequest(token.CASEaccessToken, newRenewToken);
                        token.CASEaccessToken = newTokenResp.accessToken;
                        token.CASESessionID = newTokenResp.sessionID;
                        token.expiresAt = newTokenResp.expiresAt;
                        token.renewSessionAt = Math.floor((newTokenResp.expiresAt + (Date.now() / 1000)) / 2);
                        token.isAdmin = newTokenResp.isAdmin;

                        return token;
                    } catch (err: unknown) {
                        console.error(err)
                        // console.error(e)
                        return token;
                    }
                }
                const devUser = token.provider === DEV_LOGIN_PROVIDER_ID ? findDevLoginUser(token.email ?? '') : undefined;
                if (devUser) {
                    // No Entra token to renew: sign in again as the same user.
                    try {
                        const response = await signInWithIdPRequest({
                            instanceId: process.env.INSTANCE_ID ? process.env.INSTANCE_ID : 'default',
                            sub: devLoginSub(devUser.email),
                            name: devUser.name || devUser.email,
                            email: devUser.email,
                            provider: DEV_LOGIN_PROVIDER_ID,
                            roles: devUser.roles ?? [],
                        })
                        setCASEToken(token, response)
                    } catch (err: unknown) {
                        console.error(err)
                    }
                }
                return token
            }
            return token
        },
        async session({ session, token }) {
            session.CASEaccessToken = token.CASEaccessToken;
            session.tokenExpiresAt = token.expiresAt;
            session.isAdmin = token.isAdmin;
            return session
        }
    },
    logger: {
        //debug: (...args) => console.log(...args),
        error: (...args) => console.error(...args),
        warn: (...args) => console.warn(...args),
    }
})

declare module "next-auth" {
    interface User {
        sub?: string;
        roles?: string[];
    }

    interface Session {
        CASESessionID?: string;
        CASEaccessToken?: string;
        isAdmin?: boolean;
        tokenExpiresAt?: number;
    }

}

declare module 'next-auth/jwt' {
    /** Returned by the `jwt` callback and `auth`, when using JWT sessions */
    interface JWT {
        provider?: string
        CASEaccessToken?: string
        CASESessionID?: string
        expiresAt?: number
        renewSessionAt?: number
        isAdmin?: boolean
        error?: "RefreshAccessTokenError" | "LoginFailed"
    }
}
