/** Resolves with what `work` gives, or at `ms` with nothing, whichever is first. A failing `work` counts as nothing. */
export async function waitUpTo<T>(work: Promise<T>, ms: number): Promise<T | undefined> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), ms);
    });

    try {
        return await Promise.race([work.catch(() => undefined), timeout]);
    } finally {
        clearTimeout(timer);
    }
}
