import type { Job } from "../../../shared/contracts.js";
import { ApplicationError } from "../../domain/models.js";

export class ArchiveVerificationError extends ApplicationError {
  constructor(
    readonly reason: NonNullable<Job["archiveFailure"]>,
    message: string,
    options?: ErrorOptions,
  ) {
    super("INVALID_INPUT", message, 400, options);
  }
}
