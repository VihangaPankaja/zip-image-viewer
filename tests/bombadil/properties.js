import { always, now, eventually } from "@antithesishq/bombadil";
import {
  actions,
  extract,
  registerCustomAction,
  getFingerprint,
} from "@antithesishq/bombadil/browser";
export {
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from "@antithesishq/bombadil/browser/defaults/properties";

const state = extract(({ document }) => {
  const visibility = { visibilityProperty: true, opacityProperty: true };
  const all = (selector) => Array.from(document.querySelectorAll(selector));
  const dialog = document.querySelector("dialog[open]");
  const buttons = Array.from((dialog ?? document).querySelectorAll("button")).filter((el) =>
    el.checkVisibility(visibility),
  );
  const find = (name) => buttons.find((el) => el.textContent.trim() === name);
  const tabs = all('[role="tab"][aria-selected="true"]');
  const panels = all('[role="tabpanel"]');
  const activePanels = panels.filter((panel) => !panel.hidden);
  const zip = all('dialog[open] input[aria-label$=".txt"]');
  const candidates = all("dialog[open] .discovery-candidate input");
  const input = dialog?.querySelector('input[type="url"]');
  const flags = { ...document.documentElement.dataset };
  const count = zip.filter((el) => el.checked).length;
  const selected = candidates.filter((el) => el.checked).length;
  const targets = [];
  function offer(el) {
    if (!el || el.disabled || el.getAttribute("aria-selected") === "true") return;
    const rect = el.getBoundingClientRect();
    const point = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    if (el.contains(document.elementFromPoint(point.x, point.y)))
      targets.push({ Click: { fingerprint: getFingerprint(el), point } });
  }
  const names = (...list) => list.forEach((name) => offer(find(name)));
  const retry = find("Retry failed HTTP downloads (1)");
  const pending =
    input?.disabled ||
    find("Starting…") ||
    find("Queuing retries…") ||
    (flags.accepted && !flags.recovered);
  const covered =
    flags.recovered &&
    flags.extracted &&
    flags.enqueued &&
    flags.close &&
    flags.downloads &&
    flags.explore;
  if (!dialog) {
    if (!flags.explore || covered) names("Explore");
    names("Downloads", "Review ZIP contents");
    if (!flags.enqueued || !flags.close || covered) names("Add downloads");
    offer(retry);
  } else if (zip.length) {
    if (flags.toggled && count && !flags.extracted) {
      names("Extract selected files");
      zip.forEach(offer);
    } else {
      zip.forEach(offer);
      names("Select all", "Select none", "Close");
    }
  } else if (input) {
    if (covered)
      names("Inspect page", "Close", "Clear selection", "Select all matching", "Add selected");
    if (!candidates.length) names("Inspect page");
    else if (!selected || covered) candidates.forEach(offer);
    else if (flags.edited) names("Add selected");
  } else names("From a page", "Close");
  if (dialog && !flags.close) names("Close");
  const canEdit = input && (covered || !input.value || (selected && !flags.edited));
  return {
    flags,
    submissionMissing: !dialog && !!flags.pendingSubmission,
    targets: pending ? [] : targets,
    url: canEdit && !pending ? input.value : null,
    navigation:
      tabs.length === 1 &&
      (!flags.requestedTab || tabs[0].textContent.trim() === flags.requestedTab) &&
      activePanels.length === 1 &&
      activePanels[0].id === tabs[0].getAttribute("aria-controls") &&
      panels.every((panel) => panel.checkVisibility(visibility) === !panel.hidden),
    archiveCount:
      !zip.length ||
      !!find("Starting…") ||
      (zip.length === 3 &&
        dialog
          .querySelector('[role="status"]')
          ?.textContent.trim()
          .startsWith(count + " file") &&
        find("Extract selected files")?.disabled === (count === 0)),
    fresh:
      !input ||
      input.value === flags.inspected ||
      (!candidates.length && !selected && find("Add selected")?.disabled),
    addEnabled: !input || input.disabled || find("Add selected")?.disabled === (selected === 0),
  };
});

// A URL replacement is a single replayable edit, including when a file is checked.
const edit = registerCustomAction("replacePage", async (document, window, url) => {
  const input = document.querySelector('dialog[open] input[type="url"]');
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(input, url);
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
});

// Keep replay independent of how many browser frames an RPC refresh takes.
const settle = registerCustomAction("settle", async (document, window) => {
  const flags = document.documentElement.dataset;
  const end = window.performance.now() + 5000;
  const ready = () => {
    switch (flags.settling) {
      case "Add selected":
      case "Extract selected files":
        return !flags.pendingSubmission && !document.querySelector("dialog[open]");
      case "Review ZIP contents":
        return !!document.querySelector('dialog[open] input[aria-label$=".txt"]');
      case "Inspect page": {
        const candidates = document.querySelectorAll("dialog[open] .discovery-candidate");
        return (
          !!flags.inspectionPrefix &&
          candidates.length === 3 &&
          Array.from(candidates).every(
            (candidate) =>
              candidate.querySelector("input:enabled") &&
              candidate.querySelector(".discovery-url")?.title.startsWith(flags.inspectionPrefix),
          )
        );
      }
      case "Retry failed HTTP downloads (1)":
        return !flags.pendingRetry;
    }
  };
  while (!ready() && window.performance.now() < end)
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
  if (!ready()) flags.stuck = flags.settling;
  delete flags.settling;
});
export const mutationsSettle = always(() => !state.current.flags.stuck);
export const everySubmissionSent = always(() => !state.current.submissionMissing);
export const explore = actions(() => {
  if (state.current.flags.settling) return [settle()];
  const { targets, url } = state.current;
  const options = [...targets];
  if (url !== null)
    for (const page of ["https://pilot.example.com/a/", "https://pilot.example.com/b/"])
      if (page !== url) options.push(edit(page));
  return options.length ? options : ["Wait"];
});
export const activePanelMatchesTab = always(() => state.current.navigation);
export const archiveCountMatchesFiles = always(() => state.current.archiveCount);
export const extractionMatchesSelection = always(() => !state.current.flags.badArchive);
export const editsInvalidateCandidates = always(() => state.current.fresh);
export const selectionControlsSubmission = always(() => state.current.addEnabled);
export const enqueueMatchesReviewedFiles = always(() => !state.current.flags.badEnqueue);
export const onlyFailedJobRetried = always(() => !state.current.flags.badRetry);
export const knownRequestsOnly = always(() => !state.current.flags.failure);
export const retryRecovers = always(
  now(() => !!state.current.flags.rejected).implies(
    eventually(() => !!state.current.flags.retryable).within(5, "seconds"),
  ),
);
export const retryQueuesJob = always(
  now(() => !!state.current.flags.accepted).implies(
    eventually(() => !!state.current.flags.recovered).within(5, "seconds"),
  ),
);
