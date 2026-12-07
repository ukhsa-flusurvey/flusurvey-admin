'use client';

import React from 'react';
import { useSearchParams } from 'next/navigation';
import ListItem, { ManagementUser } from './ListItem';
import { toDate } from '@/lib/format-date';
import { SORT_PARAM, parseSortOption } from './sort';

// Fixed locale, so the server and the browser render the same order.
const compareByName = (a: ManagementUser, b: ManagementUser) => a.username.localeCompare(b.username, 'en');

// Most recent login first; users who never logged in at the end, by name.
const compareByLastActivity = (a: ManagementUser, b: ManagementUser) => {
    const ta = a.lastLoginAt ? toDate(a.lastLoginAt)?.getTime() : undefined;
    const tb = b.lastLoginAt ? toDate(b.lastLoginAt)?.getTime() : undefined;
    if (ta === undefined && tb === undefined) {
        return compareByName(a, b);
    }
    if (ta === undefined) {
        return 1;
    }
    if (tb === undefined) {
        return -1;
    }
    return tb - ta || compareByName(a, b);
};

interface ManagementUserListProps {
    users: ManagementUser[];
}

const ManagementUserList: React.FC<ManagementUserListProps> = ({ users }) => {
    // Set by ManagementUsersSort in the card's title row.
    const searchParams = useSearchParams();
    const sort = parseSortOption(searchParams.get(SORT_PARAM));

    const showProvider = new Set(users.map((user) => user.provider ?? '')).size > 1;

    const sortedUsers = React.useMemo(() => {
        return [...users].sort(sort === 'lastActivity' ? compareByLastActivity : compareByName);
    }, [users, sort]);

    return (
        <div>
            <ul className='divide-y divide-black/10'>
                {sortedUsers.map((user) => (
                    <ListItem key={user.id} user={user} showProvider={showProvider} />
                ))}
            </ul>
        </div>
    );
};

export default ManagementUserList;
