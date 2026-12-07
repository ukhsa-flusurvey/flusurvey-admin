import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Activity, ChevronRight, UserRound } from 'lucide-react';
import Link from 'next/link';
import React from 'react';
import RelativeDate from '@/components/RelativeDate';

export interface ManagementUser {
    id: string;
    sub?: string;
    email: string;
    username: string;
    imageUrl?: string;
    isAdmin: boolean;
    lastLoginAt?: Date;
    createdAt?: Date;
    provider?: string;
}

interface ListItemProps {
    user: ManagementUser;
    /** Only worth showing when users log in through different providers; the detail page always shows it. */
    showProvider?: boolean;
}

/** Up to two initials from the name, e.g. "Rita Researcher" -> "RR". */
const initials = (name: string) =>
    name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('');

const ListItem: React.FC<ListItemProps> = (props) => {
    const userInitials = initials(props.user.username);
    return (
        <li>
            <Link
                href={`/tools/user-management/management-users/${props.user.id}`}
                className='flex gap-4 rounded-sm items-center px-2 py-3 hover:bg-gray-100 transition-colors duration-200 ease-in-out cursor-pointer'
            >
                <Avatar className='size-12'>
                    <AvatarImage src={props.user.imageUrl || ""} />
                    <AvatarFallback className="bg-slate-400 text-white font-semibold">
                        {userInitials || <UserRound className='size-8' />}
                    </AvatarFallback>
                </Avatar>
                <div className='grow min-w-0 space-y-1'>
                    <div className='font-bold flex items-center gap-4'>
                        {props.user.username}
                        {props.user.isAdmin ? <Badge>
                            Admin
                        </Badge> : null}

                        {props.showProvider && props.user.provider ? <Badge variant={"outline"}>{props.user.provider}</Badge> : null}
                    </div>
                    <div className='text-sm truncate'>
                        {props.user.email}
                    </div>
                </div>
                {/* Fixed width, so the last login lines up in a column whatever the name and email. */}
                <div className='flex shrink-0 w-36 items-center justify-end gap-1'>
                    <Activity className='size-4 shrink-0 text-neutral-600' aria-label='Last login' />
                    <p className='text-xs text-neutral-500'>
                        <RelativeDate date={props.user.lastLoginAt} fallback='Never logged in' />
                    </p>
                </div>
                <div>
                    <ChevronRight className='size-6 text-neutral-600' />
                </div>

            </Link>
        </li>
    );
};

export default ListItem;
