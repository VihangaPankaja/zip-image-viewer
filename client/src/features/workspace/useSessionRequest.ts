import { useCallback, type Dispatch, type SetStateAction, type SubmitEvent } from "react";
import { jobPayloadSchema, type JobPayload, type OversizePrompt } from "./sessionSchemas";
import { sessionRequestErrorSchema } from "../../../../shared/contracts";
import type { JobTransport } from "./useJobTransport";

type SessionRequestContext = Pick<
  JobTransport,
  "closeJobEvents" | "latestJobIdRef" | "stopJobPolling"
> & {
  attachJobEvents: (jobId: string, nextUrl: string) => void;
  downloadOptions: unknown;
  downloadSettings: unknown;
  setActiveJob: Dispatch<SetStateAction<JobPayload | null>>;
  setError: Dispatch<SetStateAction<string>>;
  setIsLoading: Dispatch<SetStateAction<boolean>>;
  setOversizePrompt: Dispatch<SetStateAction<OversizePrompt | null>>;
  setSlideshowOpen: Dispatch<SetStateAction<boolean>>;
};

async function loadSessionRequest(
  context: SessionRequestContext,
  url: string,
  confirmOversize: boolean,
) {
  context.setIsLoading(true);
  context.setError("");
  context.setOversizePrompt(null);
  context.setSlideshowOpen(false);
  try {
    const response = await fetch("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url,
        confirmOversize,
        downloadOptions: context.downloadOptions,
        downloadSettings: context.downloadSettings,
      }),
    });
    const raw: unknown = await response.json();
    if (!response.ok) {
      const error = sessionRequestErrorSchema.safeParse(raw).data?.error;
      throw new Error(
        (typeof error === "string" ? error : error?.message) || "Could not open file URL.",
      );
    }
    const payload = jobPayloadSchema.safeParse(raw).data;
    if (!payload) throw new Error("Could not open file URL.");
    context.latestJobIdRef.current = payload.id;
    context.setActiveJob(payload);
    context.attachJobEvents(payload.id, url);
  } catch (error) {
    context.setError(error instanceof Error ? error.message : "Could not open file URL.");
    context.latestJobIdRef.current = "";
    context.setActiveJob(null);
    context.stopJobPolling();
    context.closeJobEvents();
  }
}

async function submitSession(
  event: SubmitEvent<HTMLFormElement>,
  zipUrl: string,
  setError: Dispatch<SetStateAction<string>>,
  loadSession: (url: string, confirmOversize?: boolean) => Promise<void>,
) {
  event.preventDefault();
  const url = zipUrl.trim();
  if (!url) {
    setError("Paste a public ZIP URL to start browsing.");
    return;
  }
  await loadSession(url, false);
}

export function useSessionRequest(context: SessionRequestContext, zipUrl: string) {
  const loadSession = useCallback(
    (url: string, confirmOversize = false) => loadSessionRequest(context, url, confirmOversize),
    [context],
  );
  const handleSubmit = useCallback(
    (event: SubmitEvent<HTMLFormElement>) =>
      submitSession(event, zipUrl, context.setError, loadSession),
    [context.setError, loadSession, zipUrl],
  );
  return { handleSubmit, loadSession };
}
