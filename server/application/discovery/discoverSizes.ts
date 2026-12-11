import { ApplicationError } from "../../domain/models.js";
import { probeFileSizes } from "../../infrastructure/discovery/probeFileSizes.js";

let checking = false;

export async function discoverSizes(urls: readonly string[], signal?: AbortSignal) {
  if (checking)
    throw new ApplicationError(
      "CONFLICT",
      "Another file size check is running. Try again shortly.",
      409,
    );
  checking = true;
  try {
    return await probeFileSizes(urls, { signal });
  } catch {
    throw new ApplicationError("INVALID_INPUT", "Could not check file sizes.", 400);
  } finally {
    checking = false;
  }
}
