export async function fetchJson(input: RequestInfo | URL, init?: RequestInit): Promise<unknown> {
  const response = await fetch(input, init);
  const payload: unknown = await response.json().catch((error: unknown) => {
    if (response.ok || init?.signal?.aborted) throw error;
    return null;
  });

  if (!response.ok) {
    const error =
      typeof payload === "object" && payload !== null && "error" in payload
        ? payload.error
        : undefined;
    const message =
      typeof error === "string" && error ? error : `Request failed (${String(response.status)})`;
    throw new Error(message);
  }

  return payload;
}
