import { jobSocketPacketSchema, type jobPayloadSchema } from "../../../shared/contracts";
import type { z } from "zod";

type JobSocketPacket = z.infer<typeof jobSocketPacketSchema>;

type JobSocketHandlers = {
  onJob: (_payload: z.infer<typeof jobPayloadSchema>) => void;
  onMalformedPayload: () => void;
  onSocketError: () => void;
  onSocketClose: () => void;
};

function getJobSocketUrl(jobId: string): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws/jobs?jobId=${encodeURIComponent(jobId)}`;
}

export function parseJobSocketPacket(value: string): JobSocketPacket {
  try {
    return jobSocketPacketSchema.parse(JSON.parse(value));
  } catch {
    throw new Error("Malformed job update");
  }
}

export function openJobSocket(jobId: string, handlers: JobSocketHandlers): WebSocket {
  const socket = new WebSocket(getJobSocketUrl(jobId));

  socket.addEventListener("message", (event) => {
    try {
      if (typeof event.data !== "string") throw new Error("Malformed job update");
      const packet = parseJobSocketPacket(event.data);
      if (packet.type === "error") {
        handlers.onSocketError();
        return;
      }
      if (packet.job.id !== jobId) throw new Error("Malformed job update");
      handlers.onJob(packet.job);
    } catch {
      handlers.onMalformedPayload();
    }
  });

  socket.addEventListener("error", handlers.onSocketError);
  socket.addEventListener("close", handlers.onSocketClose);

  return socket;
}
