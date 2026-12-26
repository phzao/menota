export type MappedRun = <T>(run: () => Promise<T>) => Promise<T>;

// Each module keeps its own mapper; unknown errors pass through it unchanged.
export function errorsMappedBy(
  toHttpError: (error: unknown) => unknown,
): MappedRun {
  return async (run) => {
    try {
      return await run();
    } catch (error) {
      throw toHttpError(error);
    }
  };
}
