import { ApplicationError, type SessionJob } from "../../domain/models.js";

export function retryDownloadJob(
  previous: SessionJob | undefined,
  retry: (job: SessionJob) => SessionJob,
  expectedFailureAt?: number,
): SessionJob {
  if (!previous) throw new ApplicationError("NOT_FOUND", "Job not found.", 404);
  if (
    expectedFailureAt !== undefined &&
    (previous.status !== "error" ||
      previous.sourceKind !== "http" ||
      !previous.storageRoot ||
      previous.updatedAt !== expectedFailureAt)
  ) {
    throw new ApplicationError(
      "CONFLICT",
      "The failed HTTP download changed. Review the current queue before retrying.",
      409,
    );
  }
  if (previous.status !== "error" && previous.status !== "cancelled") {
    throw new ApplicationError("CONFLICT", "Only failed or cancelled jobs can be retried.", 409);
  }
  return retry(previous);
}
