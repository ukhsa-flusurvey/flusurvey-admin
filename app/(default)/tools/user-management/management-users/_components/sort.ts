export type SortOption = 'name' | 'lastActivity';

export const SORT_PARAM = 'sort';

export const parseSortOption = (value: string | null): SortOption => {
    return value === 'lastActivity' ? 'lastActivity' : 'name';
};
