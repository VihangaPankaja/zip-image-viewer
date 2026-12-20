import type { ComponentProps } from "react";
import type { Job } from "../../../../../shared/contracts";
import { downloadTitle } from "../useQueueRetryActions";

type Props = Pick<ComponentProps<"button">, "disabled" | "onClick"> & {
  job: Job;
  children: string;
};

export function DownloadActionButton({ job, children, ...props }: Props) {
  return (
    <button type="button" aria-label={`${children}: ${downloadTitle(job)}`} {...props}>
      {children}
    </button>
  );
}
