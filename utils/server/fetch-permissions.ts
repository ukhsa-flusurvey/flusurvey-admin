import type { ManagementUserAppRole, ManagementUserPermission } from "@/lib/data/userManagementAPI";
import { fetchCASEManagementAPI } from "./fetch-case-management-api";

export interface CurrentUserPermissions {
    error?: string;
    /** The management API's HTTP status, set together with `error`. */
    status?: number;
    isAdmin: boolean;
    permissions: Array<ManagementUserPermission>;
    appRoles?: Array<ManagementUserAppRole> | null;
}

/**
 * The permissions and app roles of the user holding `accessToken`. Takes the token instead of
 * reading the session, so `proxy.ts` can use it too; throws when the management API can't be reached.
 */
export const fetchPermissionsForToken = async (accessToken: string): Promise<CurrentUserPermissions> => {
    const resp = await fetchCASEManagementAPI(
        '/v1/auth/permissions',
        accessToken,
        {
            revalidate: 0,
        }
    );
    if (resp.status !== 200) {
        return { error: `Failed to fetch permissions: ${resp.status} - ${resp.body?.error}`, status: resp.status, isAdmin: false, permissions: [] };
    }
    return resp.body;
}
