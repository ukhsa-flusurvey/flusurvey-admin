import { format } from 'date-fns';

// One unambiguous date format for the whole app, the same for every browser
// locale: "30 Nov 2026, 14:05". Avoid toLocaleString(), which renders
// "11/30/2026" for the many people whose browser or server runs en-US.
export const DATE_TIME_FORMAT = 'd MMM yyyy, HH:mm';

export type DateInput = Date | string | number;

export const toDate = (value: DateInput): Date | undefined => {
    const date = value instanceof Date ? value : new Date(value);
    // Treat Unix epoch 0 and Go's zero time (year 1) as "not set".
    return isNaN(date.getTime()) || date.getTime() <= 0 ? undefined : date;
};

export const formatDateTime = (value: DateInput): string => {
    const date = toDate(value);
    return date ? format(date, DATE_TIME_FORMAT) : '-';
};

// numeric 'always' says "1 day ago", not "yesterday": the day count is elapsed
// time, which does not always match the calendar day.
const relativeTimeFormat = new Intl.RelativeTimeFormat('en', { numeric: 'always' });

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * "just now", "5 minutes ago", "1 day ago", "in 3 days" while the date is
 * less than `relativeForDays` days away from `now`; the full date and time
 * after that.
 */
export const formatRelativeOrDateTime = (
    value: DateInput,
    now: Date = new Date(),
    relativeForDays = 7,
): string => {
    const date = toDate(value);
    if (!date) {
        return '-';
    }
    const diff = date.getTime() - now.getTime();
    const abs = Math.abs(diff);

    if (abs >= relativeForDays * DAY) {
        return formatDateTime(date);
    }
    if (abs < MINUTE) {
        return 'just now';
    }
    if (abs < HOUR) {
        return relativeTimeFormat.format(Math.round(diff / MINUTE), 'minute');
    }
    if (abs < DAY) {
        return relativeTimeFormat.format(Math.round(diff / HOUR), 'hour');
    }
    return relativeTimeFormat.format(Math.round(diff / DAY), 'day');
};
