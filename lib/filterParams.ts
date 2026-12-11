export function cleanOptions(values: unknown[]): string[] {
    const seen = new Set<string>();
    values.forEach((value) => {
        if (value === null || value === undefined) return;
        const text = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).trim();
        if (text) seen.add(text);
    });
    return Array.from(seen).sort((a, b) => a.localeCompare(b));
}

export function csvValues(value?: string | null): string[] {
    return (value || '')
        .split(',')
        .map((part) => part.trim())
        .filter((part) => part && part !== 'all');
}

export function isoToDdMmYyyy(value?: string): string {
    const match = (value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

export function ddMmYyyyToIso(value?: string): string {
    const match = (value || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
}

export function withCurrentValue(options: string[], current?: string): string[] {
    if (!current || options.includes(current)) return options;
    return [current, ...options];
}
