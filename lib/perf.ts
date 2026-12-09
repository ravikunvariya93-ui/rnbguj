export function timed<T>(label: string, fn: () => Promise<T>, enabled: boolean): Promise<T> {
    if (!enabled) return fn();
    const start = performance.now();
    return fn().finally(() => {
        console.log(`[perf] ${label}: ${(performance.now() - start).toFixed(1)}ms`);
    });
}
