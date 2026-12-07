'use client';

import React from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { ArrowDownAZ, ClockArrowDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SORT_PARAM, parseSortOption } from './sort';

const labels = {
    name: 'Name (A–Z)',
    lastActivity: 'Last activity',
};

const ManagementUsersSort: React.FC = () => {
    const searchParams = useSearchParams();
    const pathname = usePathname();
    const sort = parseSortOption(searchParams.get(SORT_PARAM));

    const onSortChange = (value: string) => {
        const params = new URLSearchParams(searchParams);
        if (value === 'name') {
            params.delete(SORT_PARAM);
        } else {
            params.set(SORT_PARAM, value);
        }
        const query = params.toString();
        // Update the URL without a navigation: the users are already loaded, so
        // re-rendering the page on the server would only fetch them again.
        window.history.replaceState(null, '', query ? `${pathname}?${query}` : pathname);
    };

    // The icon shows the current order.
    const Icon = sort === 'lastActivity' ? ClockArrowDown : ArrowDownAZ;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant='ghost' size='icon' aria-label={`Sort: ${labels[sort]}`} title={`Sort: ${labels[sort]}`}>
                    <Icon className='size-5' />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
                <DropdownMenuLabel>Sort by</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={sort} onValueChange={onSortChange}>
                    <DropdownMenuRadioItem value='name'>{labels.name}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value='lastActivity'>{labels.lastActivity}</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
};

export default ManagementUsersSort;
