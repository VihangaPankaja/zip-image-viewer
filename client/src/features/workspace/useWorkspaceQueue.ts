import { transferEligibility, type TransferAction } from "../../../../shared/queueControls";
import { safe } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queueConflictMessage } from "../../../../shared/contracts";
import type {
  Job,
  SessionSummary,
  TorrentLimits,
  TorrentPriority,
} from "../../../../shared/contracts";
import type { DownloadOptions } from "../../types/download";
import { workspaceRpc, workspaceRpcClient } from "../../services/orpcClient";
import { useQueueActions, type FailedHttpRetry } from "./useQueueActions";

async function reorderJobs(jobIds: string[]) {
  const result = await safe(workspaceRpcClient.jobs.reorder({ jobIds }));
  if (result.isSuccess) return result.data;
  if (result.isDefined) {
    const code = result.error.code;
    const messages = { CONFLICT: queueConflictMessage } satisfies Record<typeof code, string>;
    if (Object.hasOwn(messages, code)) throw new Error(messages[code]);
  }
  throw result.error;
}

async function retryFailedHttpDownloads(targets: readonly FailedHttpRetry[]) {
  const failedIds: string[] = [];
  for (const target of targets) {
    try {
      await workspaceRpcClient.jobs.retry(target);
    } catch {
      failedIds.push(target.id);
    }
  }
  return failedIds;
}

async function controlTransfers(action: TransferAction, jobs: readonly Job[]) {
  const result = { succeeded: 0, ineligible: 0, finished: 0, failed: [] as Job[] };
  for (const job of jobs) {
    const eligibility = transferEligibility(job, action);
    if (eligibility !== "eligible") {
      result[eligibility]++;
      continue;
    }
    const reply = await safe(workspaceRpcClient.jobs[action]({ id: job.id }));
    if (reply.isSuccess) result.succeeded++;
    else if (!reply.isDefined) result.failed.push(job);
    else if (reply.error.code === "ALREADY_FINISHED") result.finished++;
    else result.ineligible++;
  }
  return result;
}

function useTorrentControls(control: <Result>(promise: Promise<Result>) => Promise<Result>) {
  const filePriorityMutation = useMutation(workspaceRpc.jobs.setFilePriority.mutationOptions());
  const torrentLimitsQuery = useQuery(
    workspaceRpc.torrentLimits.get.queryOptions({ refetchInterval: 2_000 }),
  );
  const torrentLimitsMutation = useMutation(workspaceRpc.torrentLimits.update.mutationOptions());
  return {
    setFilePriority: (id: string, fileId: string, priority: TorrentPriority) =>
      control(filePriorityMutation.mutateAsync({ id, fileId, priority })),
    torrentLimits: torrentLimitsQuery.data ?? {
      downloadBytesPerSec: 0,
      uploadBytesPerSec: 0,
    },
    setTorrentLimits: (limits: TorrentLimits) => control(torrentLimitsMutation.mutateAsync(limits)),
  };
}

export function useDownloadListStatus() {
  // Workspace owns polling. Observe its cache only while Downloads is mounted.
  const query = useQuery(workspaceRpc.jobs.list.queryOptions({ enabled: false, retry: false }));
  return {
    status: query.status,
    refreshing: query.isFetching,
    refresh: () => query.refetch({ cancelRefetch: false }),
  };
}

export function useWorkspaceQueue() {
  const queryClient = useQueryClient();
  const jobsQuery = useQuery(
    workspaceRpc.jobs.list.queryOptions({
      refetchInterval: 1_000,
      retry: false,
    }),
  );
  const sessionsQuery = useQuery(
    workspaceRpc.sessions.list.queryOptions({
      refetchInterval: 4_000,
      retry: false,
    }),
  );
  const enqueueMutation = useMutation(workspaceRpc.jobs.enqueue.mutationOptions());
  const cancelMutation = useMutation(workspaceRpc.jobs.cancel.mutationOptions());
  const confirmMutation = useMutation(workspaceRpc.jobs.confirm.mutationOptions());
  const selectFilesMutation = useMutation(workspaceRpc.jobs.selectFiles.mutationOptions());
  const retryMutation = useMutation(workspaceRpc.jobs.retry.mutationOptions());
  const removeMutation = useMutation(workspaceRpc.jobs.remove.mutationOptions());
  const reorderMutation = useMutation({
    ...workspaceRpc.jobs.reorder.mutationOptions(),
    mutationFn: ({ jobIds }) => reorderJobs(jobIds),
  });
  const schedulerQuery = useQuery(
    workspaceRpc.scheduler.get.queryOptions({ refetchInterval: 2_000 }),
  );
  const schedulerMutation = useMutation(workspaceRpc.scheduler.update.mutationOptions());
  async function refresh() {
    await queryClient.invalidateQueries();
  }
  async function control<T>(operation: Promise<T>): Promise<T> {
    const result = await operation;
    await refresh();
    return result;
  }

  const torrent = useTorrentControls(control);
  const jobs = jobsQuery.data?.items ?? ([] as Job[]);
  const actions = useQueueActions(
    jobs,
    (id) => control(retryMutation.mutateAsync({ id })).then(() => undefined),
    (targets) => control(retryFailedHttpDownloads(targets)),
    (action, targets) => control(controlTransfers(action, targets)),
  );
  return {
    ...torrent,
    selectFiles: (id: string, fileIds: string[]) =>
      control(selectFilesMutation.mutateAsync({ id, fileIds })),
    cancel: (id: string) => control(cancelMutation.mutateAsync({ id })),
    confirm: (id: string) => control(confirmMutation.mutateAsync({ id })),
    enqueue: (
      items: readonly {
        url: string;
        downloadOptions: DownloadOptions;
        sourcePreference: "auto" | "http" | "torrent";
      }[],
    ) => control(enqueueMutation.mutateAsync({ items: [...items] })),
    isEnqueueing: enqueueMutation.isPending,
    jobs,
    maxConcurrent: schedulerQuery.data?.maxConcurrent ?? 2,
    remove: (id: string) => control(removeMutation.mutateAsync({ id })),
    reorder: async (jobIds: string[]) => {
      try {
        return await reorderMutation.mutateAsync({ jobIds });
      } finally {
        await queryClient.invalidateQueries({ queryKey: workspaceRpc.jobs.list.key() });
      }
    },
    actions,
    setMaxConcurrent: (maxConcurrent: number) =>
      control(schedulerMutation.mutateAsync({ maxConcurrent })),
    sessions: sessionsQuery.data?.items ?? ([] as SessionSummary[]),
    sessionsLoaded: sessionsQuery.data !== undefined,
  };
}
