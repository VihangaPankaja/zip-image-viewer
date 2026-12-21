import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { fetchJson } from "../../../../client/src/services/apiClient";

describe("fetchJson", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns parsed JSON for a successful response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        ),
      ),
    );
    await expect(fetchJson("/api/test")).resolves.toEqual({
      ok: true,
    });
  });

  it("does not turn invalid success JSON into an empty object", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response("{"))),
    );
    await expect(fetchJson("/api/test")).rejects.toThrow();
  });

  it("uses a structured API error message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ error: "Session expired" }), {
            status: 404,
            headers: { "content-type": "application/json" },
          }),
        ),
      ),
    );
    await expect(fetchJson("/api/test")).rejects.toThrow("Session expired");
  });
});
