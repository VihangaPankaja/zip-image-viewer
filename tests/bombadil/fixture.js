{
  const { window, document } = globalThis;
  const root = document.documentElement.dataset;
  const request = window.fetch.bind(window);
  const report = (message) => request("/step/" + encodeURIComponent(message));
  const archive = {
    fingerprint: "a".repeat(64),
    sourceBytes: 3,
    compressedBytes: 3,
    expandedBytes: 3,
    fileCount: 3,
    extractedCount: 0,
  };
  const entries = ["a", "b", "c"].map((id) => ({
    id,
    path: id + ".txt",
    type: "file",
    compressedBytes: 1,
    expandedBytes: 1,
    extracted: false,
  }));
  function job(index, status, phase) {
    return {
      id: "00000000-0000-4000-8000-00000000000" + index,
      url: "https://pilot.example.com/" + index + ".zip",
      sourceKind: "http",
      retained: true,
      torrentFiles: [],
      status,
      phase,
      percent: null,
      queuePosition: index,
      createdAt: index,
      updatedAt: index + 10,
    };
  }
  const zip = { ...job(1, "awaiting_selection", "selecting"), archive };
  const failed = job(2, "error", "error");

  // Capture the user's intent before React handles a click or clears the dialog.
  const checked = (selector) => Array.from(document.querySelectorAll(selector + ":checked"));
  const selectedUrls = () =>
    checked(".discovery-candidate input").map(
      (input) => input.closest("label").querySelector(".discovery-url").title,
    );
  const page = () => document.querySelector('dialog[open] input[type="url"]')?.value;
  let intent;
  let inspectionNumber = 0;
  let requestedPage;
  function expectSubmission(next) {
    // Run-wide coverage cannot prove that this particular click sent an RPC.
    root.pendingSubmission = next.path;
    intent = next;
  }
  document.addEventListener(
    "click",
    (event) => {
      const target = event.target;
      if (target.matches('input[aria-label$=".txt"]')) {
        root.toggled = "yes";
        void report("zip-toggle");
      }
      const name = target.closest("button")?.textContent.trim();
      if (!name) return;
      if (name === "Retry failed HTTP downloads (1)") {
        if (root.pendingRetry) root.badRetry = "yes";
        root.pendingRetry = "request";
      }
      if (name === "Inspect page") {
        requestedPage = page();
        delete root.inspectionPrefix;
      }
      if (
        [
          "Add selected",
          "Extract selected files",
          "Inspect page",
          "Retry failed HTTP downloads (1)",
          "Review ZIP contents",
        ].includes(name)
      )
        root.settling = name;
      if (["Explore", "Downloads"].includes(name)) root.requestedTab = name;
      if (["Explore", "Downloads", "Close"].includes(name)) {
        root[name.toLowerCase()] = "yes";
        void report(name);
      }
      if (name === "Close") {
        intent = undefined;
        root.inspected = "";
      }
      if (name === "Extract selected files")
        expectSubmission({
          path: "/rpc/archives/select",
          values: checked('dialog input[aria-label$=".txt"]').map((input) =>
            input.getAttribute("aria-label").slice(0, -4),
          ),
        });
      if (name === "Add selected")
        expectSubmission({ path: "/rpc/jobs/enqueue", values: selectedUrls(), page: page() });
    },
    true,
  );
  document.addEventListener(
    "input",
    (event) => {
      if (event.target.type !== "url") return;
      if (selectedUrls().length && page() !== root.inspected) {
        root.edited = "yes";
        void report("edited");
      }
      intent = undefined;
    },
    true,
  );
  function matches(path, values) {
    const expected = intent;
    intent = undefined;
    return (
      expected?.path === path &&
      expected.values.length > 0 &&
      (path === "/rpc/archives/select" ||
        (expected.page &&
          expected.page === root.inspected &&
          values.every((url) => url.startsWith(root.inspectionPrefix)))) &&
      JSON.stringify(expected.values.sort()) === JSON.stringify(values.slice().sort())
    );
  }
  const visibility = { visibilityProperty: true, opacityProperty: true };
  const results = new window.MutationObserver(() => {
    if (root.pendingRetry === "rejection") {
      const alert = document.querySelector(".download-retry-report [role=alert]");
      const canRetry = Array.from(document.querySelectorAll("button:enabled")).some(
        (button) =>
          button.checkVisibility(visibility) &&
          button.textContent.trim() === "Retry failed HTTP downloads (1)",
      );
      if (
        canRetry &&
        alert?.checkVisibility(visibility) &&
        alert.textContent === "Could not retry: 2.zip."
      ) {
        root.retryable = "yes";
        delete root.pendingRetry;
        void report("retryable");
      }
    }
    const status = document.querySelector(".download-retry-report [role=status]");
    if (
      root.pendingRetry === "success" &&
      status?.checkVisibility(visibility) &&
      status.textContent === "Queued 1 of 1 retries."
    ) {
      root.recovered = "yes";
      delete root.pendingRetry;
      void report("recovered");
      results.disconnect();
    }
  });
  results.observe(document.documentElement, {
    attributeFilter: ["disabled", "hidden", "class", "style"],
    subtree: true,
    childList: true,
    characterData: true,
  });
  const response = (json) => Response.json({ json });
  window.fetch = async (input, init) => {
    const rpc = new Request(input, init);
    const path = new URL(rpc.url).pathname;
    const data = rpc.body ? (await rpc.json()).json : null;
    switch (path) {
      case "/rpc/scheduler/get":
        return response({ activeCount: 0, maxConcurrent: 2 });
      case "/rpc/torrentLimits/get":
        return response({ downloadBytesPerSec: 0, uploadBytesPerSec: 0 });
      case "/rpc/jobs/list":
        return response({ items: [zip, failed] });
      case "/rpc/sessions/list":
        return response({ items: [] });
      case "/rpc/archives/get":
        return response({ ...archive, entries });
      case "/rpc/archives/select":
        if (
          data.id !== zip.id ||
          data.fingerprint !== archive.fingerprint ||
          !matches(path, data.fileIds)
        ) {
          root.badArchive = "yes";
        } else {
          delete root.pendingSubmission;
          root.extracted = "yes";
          void report("archive");
        }
        Object.assign(zip, { status: "extracting", phase: "extracting" });
        return response(zip);
      case "/rpc/jobs/retry":
        if (
          root.pendingRetry !== "request" ||
          data.id !== failed.id ||
          data.expectedFailureAt !== failed.updatedAt ||
          failed.status !== "error"
        )
          root.badRetry = "yes";
        if (failed.status === "error" && !root.rejected) {
          root.pendingRetry = "rejection";
          root.rejected = "yes";
          void report("rejected");
          return new Response(null, { status: 503 });
        }
        if (!root.retryable) root.badRetry = "yes";
        root.pendingRetry = "success";
        root.accepted = "yes";

        Object.assign(failed, { status: "queued", phase: "queued" });
        return response(failed);
      case "/rpc/discovery/inspect":
        if (!requestedPage || data.url !== requestedPage) {
          root.failure = "Inspection does not match the clicked page";
          throw Error(root.failure);
        }
        requestedPage = undefined;
        root.inspected = data.url;
        // A repeated inspection of the same URL must render this response.
        root.inspectionPrefix = data.url + ++inspectionNumber + "/";
        return response({
          sourcePage: data.url,
          truncated: false,
          items: entries.map(({ id }) => ({
            url: root.inspectionPrefix + id + ".zip",
            name: id + ".zip",
            type: "ZIP",
            kind: "file",
            confidence: "high",
            sizeBytes: null,
            sourcePage: data.url,
          })),
        });
      case "/rpc/jobs/enqueue":
        if (
          !matches(
            path,
            data.items.map((item) => item.url),
          )
        ) {
          root.badEnqueue = "yes";
        } else {
          delete root.pendingSubmission;
          root.enqueued = "yes";
          void report("enqueue");
        }
        return response({ items: [] });
      default:
        root.failure = "Unexpected request " + path;
        void report(root.failure);
        throw Error("Unexpected request " + path);
    }
  };
}
