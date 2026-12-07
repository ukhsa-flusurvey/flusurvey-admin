'use client';

import React from 'react';
import { DateInput, formatDateTime, formatRelativeOrDateTime, toDate } from '@/lib/format-date';

interface RelativeDateProps {
    date?: DateInput;
    /** Show relative time ("3 hours ago") while the date is less than this many days away. */
    relativeForDays?: number;
    className?: string;
    /** Shown when the date is missing or not set. */
    fallback?: string;
}

/**
 * Shows a date as relative time when it is recent, and as
 * "30 Nov 2026, 14:05" otherwise, with the exact time on hover.
 *
 * Relative time and the viewer's time zone are only known in the browser, so
 * the server renders the plain date (UTC) and the browser fills in the rest
 * after hydration.
 */
const RelativeDate: React.FC<RelativeDateProps> = ({ date, relativeForDays = 7, className, fallback = '-' }) => {
    const parsed = date === undefined ? undefined : toDate(date);
    const [now, setNow] = React.useState<Date | undefined>(undefined);

    const time = parsed?.getTime();

    React.useEffect(() => {
        setNow(new Date());
        // Only relative labels change over time; absolute dates need no ticks.
        if (time === undefined || Math.abs(time - Date.now()) >= relativeForDays * 24 * 60 * 60 * 1000) {
            return;
        }
        const timer = setInterval(() => setNow(new Date()), 60 * 1000);
        return () => clearInterval(timer);
    }, [time, relativeForDays]);

    if (!parsed) {
        return <span className={className}>{fallback}</span>;
    }

    const iso = parsed.toISOString();
    return (
        <time
            dateTime={iso}
            title={now ? `${formatDateTime(parsed)} (${iso})` : iso}
            className={className}
        >
            {now ? formatRelativeOrDateTime(parsed, now, relativeForDays) : iso.slice(0, 10)}
        </time>
    );
};

export default RelativeDate;
