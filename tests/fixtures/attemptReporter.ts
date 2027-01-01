import { basename } from "node:path";
import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";

export default class AttemptReporter implements Reporter {
  onTestEnd(test: TestCase, result: TestResult) {
    // Emit immediately so a later failure cannot hide earlier attempts. Omit titles,
    // absolute paths, errors, attachments and captured application output.
    const { file, line } = test.location;
    const { duration, retry, status } = result;
    const attempt = {
      id: test.id,
      file: basename(file),
      line,
      durationMs: duration,
      retry,
      status,
    };
    process.stdout.write(`pw-attempt ${JSON.stringify(attempt)}\n`);
  }
}
