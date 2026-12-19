{
  const { window, document, HTMLInputElement } = globalThis;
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
  const calls = [];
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
        calls.push(data);
        Object.assign(zip, { status: "extracting", phase: "extracting" });
        return response(zip);
      case "/rpc/jobs/retry":
        calls.push(data);
        if (failed.status === "error" && !root.rejected) {
          root.rejected = "yes";
          return new Response(null, { status: 503 });
        }
        Object.assign(failed, { status: "queued", phase: "queued" });
        return response(failed);
      case "/rpc/discovery/inspect":
        return response({
          sourcePage: data.url,
          truncated: false,
          items: entries.map(({ id }) => ({
            url: data.url + id + ".zip",
            name: id + ".zip",
            type: "ZIP",
            kind: "file",
            confidence: "high",
            sizeBytes: null,
            sourcePage: data.url,
          })),
        });
      case "/rpc/jobs/enqueue":
        calls.push(data);
        return response({ items: [] });
      default:
        root.failure = "Unexpected request " + path;
        await report(root.failure);
        throw Error("Unexpected request " + path);
    }
  };

  const all = (selector) => Array.from(document.querySelectorAll(selector));
  const button = (name) =>
    all("button").find((node) => node.textContent.trim() === name && node.checkVisibility());
  const pause = () => new Promise((resolve) => setTimeout(resolve, 30));
  function check(ok, message) {
    if (!ok) throw Error(message);
  }
  async function wait(read, label) {
    for (let i = 0; i < 100; i++) {
      const value = read();
      if (value) return value;
      await pause();
    }
    throw Error(
      "Missing " +
        label +
        " in " +
        (document.querySelector("dialog[open]") ?? document.body).innerText.slice(-500),
    );
  }
  async function click(name) {
    const node = await wait(() => button(name), name);
    check(!node.disabled, name + " disabled");
    node.click();
    await pause();
  }
  async function navigate(view) {
    await click(view);
    const tabs = all('[role="tab"][aria-selected="true"]');
    const panels = all('[role="tabpanel"]:not([hidden])');
    check(
      tabs.length === 1 &&
        tabs[0].textContent.trim() === view &&
        panels.length === 1 &&
        panels[0].id === tabs[0].getAttribute("aria-controls") &&
        panels[0].checkVisibility(),
      "Tab and panel disagree",
    );
  }
  async function retry() {
    const label = "Retry failed HTTP downloads (1)";
    await click(label);
    await wait(() => document.body.innerText.includes("Could not retry: 2.zip."), "retry error");
    await navigate("Explore");
    await navigate("Downloads");
    await click(label);
    await wait(() => document.body.innerText.includes("Queued 1 of 1 retries."), "retry success");
    check(
      calls.length === 2 &&
        calls.every((call) => call.id === failed.id && call.expectedFailureAt === 12),
      "Wrong retry target",
    );
  }
  async function select(choice) {
    await click("Review ZIP contents");
    await click("Select none");
    const submit = "Extract selected files";
    check(button(submit)?.disabled, "Empty selection accepted");
    const expected = [];
    for (let i = 0; i <= choice; i++) {
      const entry = entries[(choice + i) % 3];
      document.querySelector('input[aria-label="' + entry.path + '"]').click();
      expected.push(entry.id);
      await pause();
      const checked = entries.filter(
        (file) => document.querySelector('input[aria-label="' + file.path + '"]').checked,
      );
      check(
        checked.length === expected.length &&
          checked.every((file) => expected.includes(file.id)) &&
          document
            .querySelector('dialog [role="status"]')
            .textContent.trim()
            .startsWith(expected.length + " file"),
        "Selection count mismatch",
      );
    }
    await click(submit);
    await wait(() => !document.querySelector("dialog[open]"), "selection close");
    const [call] = calls;
    check(
      calls.length === 1 &&
        call.id === zip.id &&
        call.fingerprint === archive.fingerprint &&
        call.fileIds.slice().sort().join() === expected.sort().join(),
      "Wrong archive submission",
    );
  }
  async function discover(choice) {
    await click("Add downloads");
    if (!document.querySelector('dialog input[type="url"]')) await click("From a page");
    const input = await wait(() => document.querySelector('dialog input[type="url"]'), "page URL");
    const edit = async (value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await pause();
    };
    const options = () => all(".discovery-candidate input:enabled");
    const inspect = async () => {
      await click("Inspect page");
      await wait(() => options().length === 3, "candidates");
      options()[choice].click();
      await pause();
    };
    const add = "Add selected";
    await edit("https://pilot.example.com/a/");
    await inspect();
    check(button(add) && !button(add).disabled, "No initial selection");
    const next = "https://pilot.example.com/b" + choice + "/";
    await edit(next);
    button(add)?.click();
    await pause();
    check(
      !calls.length && (!button(add) || button(add).disabled),
      "Stale candidate after URL edit",
    );
    await inspect();
    await click(add);
    await wait(() => !document.querySelector("dialog[open]"), "enqueue close");
    check(
      calls.length === 1 &&
        calls[0].items.length === 1 &&
        calls[0].items[0].url === next + entries[choice].id + ".zip",
      "Wrong discovery submission",
    );
  }
  const pending = [retry, select, discover];
  let count = 0;
  window.pilot = async (choice) => {
    if (root.failure || count >= 12) {
      await pause();
      return;
    }
    try {
      await navigate(choice === 1 ? "Downloads" : "Explore");
      await navigate("Downloads");
      calls.length = 0;
      const flow = pending.length ? pending.splice(choice % pending.length, 1)[0] : discover;
      await report(flow.name + " " + choice);
      await flow(choice);
      if (++count === 12 && !root.failure) {
        root.complete = "yes";
        await report("complete");
      }
    } catch (error) {
      root.failure = error.message;
      await report("FAIL " + root.failure);
    }
  };
}
