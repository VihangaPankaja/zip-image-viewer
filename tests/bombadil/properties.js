import { always } from "@antithesishq/bombadil";
import { actions, extract, registerCustomAction } from "@antithesishq/bombadil/browser";

const state = extract(({ document }) => ({ ...document.documentElement.dataset }));
const step = registerCustomAction("step", async (document, window, choice) => {
  await window.pilot(choice);
});
const idle = registerCustomAction("idle", async (_document, window) => {
  await new Promise((resolve) => window.setTimeout(resolve, 500));
});
export const explore = actions(() =>
  state.current.complete ? [idle()] : [step(0), step(1), step(2)],
);
export const consistent = always(() => !state.current.failure);
