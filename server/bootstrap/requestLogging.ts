import type { Express } from "express";
import { logEvent } from "../infrastructure/runtime/runtimePrimitives.js";
export function registerRequestLogging(app: Express) {
  app.use((req, res, next) => {
    const isTrackedRequest = req.path === "/health" || req.path.startsWith("/api");
    if (!isTrackedRequest) {
      next();
      return;
    }

    const startedAt = Date.now();
    logEvent("info", "request.start", {
      method: req.method,
      path: req.originalUrl,
      ip: req.ip,
    });

    res.on("finish", () => {
      logEvent("info", "request.finish", {
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Date.now() - startedAt,
      });
    });

    next();
  });
}
