import { Card, CardContent, CardHeader } from '@/components/ui/card';
import React from 'react';

interface CardWrapperProps {
    children: React.ReactNode;
    /** Shown after the title, e.g. the number of users. */
    count?: number;
    /** Controls on the right of the title row. */
    actions?: React.ReactNode;
}

const CardWrapper: React.FC<CardWrapperProps> = (props) => {
    return (
        <Card
            variant={"opaque"}
            className='max-w-full'
        >
            <CardHeader className='flex-row items-center justify-between gap-4 space-y-0'>
                <h2 className='text-lg font-bold'>
                    Management Users
                    {props.count !== undefined && <span className='ml-2 font-normal text-neutral-500'>{props.count}</span>}
                </h2>
                {props.actions}
            </CardHeader>
            <CardContent>
                {props.children}
            </CardContent>
        </Card>
    );
};

export default CardWrapper;
