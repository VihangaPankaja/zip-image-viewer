import { describe, expect, it } from "vite-plus/test";
import {
  jobPayloadSchema,
  sessionPayloadSchema,
} from "../../../../../client/src/features/workspace/sessionSchemas";

describe("workspace session schemas", () => {
  it("accepts valid session and job payloads", () => {
    expect(
      sessionPayloadSchema.parse({
        id: "00000000-0000-4000-8000-000000000001",
        tree: {
          name: "photos",
          path: "photos",
          type: "directory",
          children: [
            {
              extension: ".jpg",
              modifiedAt: 1768478400000,
              name: "cover.jpg",
              path: "photos/cover.jpg",
              type: "file",
            },
          ],
        },
      }),
    ).toMatchObject({
      id: "00000000-0000-4000-8000-000000000001",
      tree: { name: "photos", children: [{ modifiedAt: 1768478400000 }] },
    });
    expect(
      jobPayloadSchema.parse({
        id: "00000000-0000-4000-8000-000000000002",
        url: "https://example.com/file",
        status: "queued",
        phase: "queued",
        percent: null,
        createdAt: 1,
        updatedAt: 1,
        etaSeconds: null,
        threadMode: "segmented",
      }),
    ).toMatchObject({
      etaSeconds: null,
      threadMode: "segmented",
    });
  });

  it("rejects malformed session and job payloads", () => {
    expect(
      sessionPayloadSchema.safeParse({
        id: "00000000-0000-4000-8000-000000000001",
        tree: { name: "cover.jpg", path: "cover.jpg", type: "unknown" },
      }).success,
    ).toBe(false);
    expect(jobPayloadSchema.safeParse({}).success).toBe(false);
    expect(sessionPayloadSchema.safeParse({}).success).toBe(false);
    expect(
      sessionPayloadSchema.safeParse({
        id: "00000000-0000-4000-8000-000000000001",
        tree: { name: "file", path: "../file", type: "file" },
      }).success,
    ).toBe(false);
  });
});
