import { useEffect, useRef } from "react";

export function useModalDialog(open = true) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<Element | null>(null);
  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      openerRef.current = document.activeElement;
      dialog.showModal();
    }
    const opener = openerRef.current;
    return () => {
      requestAnimationFrame(() => {
        if (document.querySelector("dialog[open]")) return;
        const activeElement = document.activeElement;
        if (
          activeElement &&
          activeElement !== document.body &&
          activeElement.isConnected &&
          !dialog?.contains(activeElement)
        ) {
          return;
        }
        if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
        else document.getElementById("downloads-title")?.focus();
      });
    };
  }, [open]);
  return dialogRef;
}

// Keep the native modal in the top layer until both it and its backdrop finish fading.
export function useDismissibleDialog(onClose: () => void, open = true) {
  const ref = useModalDialog(open);
  function dismiss() {
    const dialog = ref.current;
    if (!dialog || dialog.inert) return;
    dialog.inert = true;
    const transitions = typeof dialog.getAnimations === "function" ? dialog.getAnimations() : [];
    if (!transitions.length) {
      onClose();
      return;
    }
    void Promise.allSettled(transitions.map((transition) => transition.finished)).then(() => {
      if (ref.current === dialog) onClose();
    });
  }
  function onCancel(event: React.SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    dismiss();
  }
  return { ref, dismiss, onCancel };
}
