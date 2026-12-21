import type { z } from "zod";
import { jobPayloadSchema, sessionPayloadSchema } from "../../../../shared/contracts";

export { jobPayloadSchema, sessionPayloadSchema };
export type SessionPayload = z.infer<typeof sessionPayloadSchema>;
type Progress = z.infer<typeof jobPayloadSchema>;
export type JobPayload = Partial<Omit<Progress, "phase">> & {
  phase?: Progress["phase"] | "transcoding";
};

export type OversizePrompt = {
  jobId?: string;
  reportedSize: number;
  limit: number;
};
