// Playwright loads modules once per worker. Share in-flight work as well as completed files.
export function workerFixture<T>(generate: () => Promise<T>) {
  let pending: Promise<T> | undefined;
  return () => {
    pending ??= Promise.resolve()
      .then(generate)
      .catch((error: unknown) => {
        pending = undefined;
        throw error;
      });
    return pending;
  };
}
