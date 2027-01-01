import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { workspaceRpc } from "../../../services/orpcClient";
import { useDismissibleDialog } from "../../../hooks/useModalDialog";
import { formatTransferBytes } from "../../../lib/formatterUtils";
import { LibrarySettings } from "./LibrarySettings";
import type { LibraryPolicy, SessionStorage } from "../../../../../shared/contracts";

type Props = {
  id: string;
  onClose: () => void;
  onDeleted: () => Promise<void>;
};
function useStorageActions({ id, onClose, onDeleted }: Props) {
  const client = useQueryClient();
  const save = useMutation(workspaceRpc.storage.save.mutationOptions());
  const clear = useMutation(workspaceRpc.storage.clear.mutationOptions());
  const pin = useMutation(workspaceRpc.storage.pin.mutationOptions());
  const remove = useMutation(workspaceRpc.sessions.remove.mutationOptions());
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pendingPin, setPendingPin] = useState<boolean | null>(null);
  async function perform(action: () => Promise<unknown>, success: string) {
    setError("");
    setMessage("");
    try {
      await action();
      await client.invalidateQueries();
      setMessage(success);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update storage.");
    }
  }
  return {
    save: (policy: LibraryPolicy, expected: LibraryPolicy) =>
      void perform(() => save.mutateAsync({ id, policy, expected }), "Library settings saved."),
    busy:
      save.isPending || pendingPin !== null || clear.isPending || pin.isPending || remove.isPending,
    pendingPin,
    message,
    error,
    clear: () =>
      void perform(() => clear.mutateAsync({ id }), "Cache cleared. Original files kept."),
    pin: (pinned: boolean) => {
      setPendingPin(pinned);
      void perform(
        () => pin.mutateAsync({ id, pinned }),
        pinned ? "Session kept until the server stops." : "Session is temporary again.",
      ).finally(() => setPendingPin(null));
    },
    remove: () =>
      void perform(async () => {
        await remove.mutateAsync({ id });
        await onDeleted();
        onClose();
      }, ""),
  };
}
type Actions = ReturnType<typeof useStorageActions>;

export function SessionStorageDialog({ id, onClose, onDeleted }: Props) {
  const dialog = useDismissibleDialog(onClose);
  const actions = useStorageActions({ id, onClose, onDeleted });
  const storage = useQuery(workspaceRpc.storage.get.queryOptions({ input: { id }, retry: false }));
  const data = storage.data;
  const [draft, setDraft] = useState<LibraryPolicy>();
  const conflict = draft && JSON.stringify(draft) !== JSON.stringify(data?.library);
  return (
    <dialog
      ref={dialog.ref}
      className="download-dialog storage-dialog"
      aria-labelledby="storage-title"
      onCancel={(event) => {
        if (actions.busy) event.preventDefault();
        else dialog.onCancel(event);
      }}
    >
      <div className="storage-dialog-content">
        <header>
          <h2 id="storage-title">Session storage</h2>
          <button
            className="ghost-button"
            type="button"
            onClick={dialog.dismiss}
            disabled={actions.busy}
          >
            Close
          </button>
        </header>
        {storage.isPending ? <p role="status">Measuring storage…</p> : null}
        {storage.error ? <p role="alert">{storage.error.message}</p> : null}
        {data ? (
          <>
            <StorageTotals data={data} />
            {data.library ? (
              <LibrarySettings
                key={JSON.stringify([id, draft ?? data.library])}
                policy={draft ?? data.library}
                onEdit={setDraft}
                conflict={!!conflict}
                protectedSource={!!data.passwordProtected}
                originalExpired={!!data.originalExpired}
                busy={actions.busy}
                save={(policy) => {
                  if (data.library) {
                    setDraft(undefined);
                    actions.save(policy, data.library);
                  }
                }}
              />
            ) : (
              <StorageRetention data={data} actions={actions} />
            )}
            <button
              className="ghost-button"
              type="button"
              disabled={actions.busy}
              onClick={actions.clear}
            >
              Clear preview & transcode cache
            </button>
            <p>
              Deletes generated media only. Library files stay available and previews regenerate
              when needed. Close playback before clearing.
            </p>
            <StorageDeletion retained={data.retained} actions={actions} />
          </>
        ) : null}
        {actions.message ? <p role="status">{actions.message}</p> : null}
        {actions.error ? <p role="alert">{actions.error}</p> : null}
      </div>
    </dialog>
  );
}

function StorageRetention({ data, actions }: { data: SessionStorage; actions: Actions }) {
  if (data.retained)
    return (
      <p>
        Retained download. Files survive viewer close, expiry and server restart until you delete
        them.
      </p>
    );
  return (
    <>
      <label className="storage-pin">
        <input
          type="checkbox"
          checked={actions.pendingPin ?? data.pinned}
          disabled={actions.busy}
          onChange={(event) => actions.pin(event.target.checked)}
        />
        Keep until the server stops
      </label>
      <p>
        {data.pinned
          ? "Closing the viewer and expiry keep these files. Server shutdown removes them."
          : "Temporary session. Closing the session, expiry or server shutdown removes its files."}
      </p>
    </>
  );
}

function StorageDeletion({ retained, actions }: { retained: boolean; actions: Actions }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!confirmDelete)
    return (
      <button
        className="ghost-button storage-delete"
        type="button"
        disabled={actions.busy}
        onClick={() => setConfirmDelete(true)}
      >
        Delete session files…
      </button>
    );
  return (
    <section aria-label="Confirm file deletion">
      <p>
        {retained
          ? "This removes the retained download, its queue entry and all downloaded files, including source data needed to resume later."
          : "This deletes all original files and generated media in this session."}{" "}
        This cannot be undone.
      </p>
      <button
        className="ghost-button"
        type="button"
        disabled={actions.busy}
        onClick={() => setConfirmDelete(false)}
      >
        Keep files
      </button>
      <button
        className="ghost-button storage-delete"
        type="button"
        disabled={actions.busy}
        onClick={actions.remove}
      >
        Delete permanently
      </button>
    </section>
  );
}

function StorageTotals({ data }: { data: SessionStorage }) {
  return (
    <dl className="storage-totals">
      <div>
        <dt>Original files</dt>
        <dd>{formatTransferBytes(data.originalsBytes)}</dd>
      </div>
      {data.extractedBytes !== undefined ? (
        <div>
          <dt>Extracted files</dt>
          <dd>{formatTransferBytes(data.extractedBytes)}</dd>
        </div>
      ) : null}
      <div>
        <dt>Previews & thumbnails</dt>
        <dd>{formatTransferBytes(data.previewsBytes)}</dd>
      </div>
      <div>
        <dt>Transcodes & remuxes</dt>
        <dd>{formatTransferBytes(data.transcodesBytes)}</dd>
      </div>
      <div>
        <dt>Derived media total</dt>
        <dd>{formatTransferBytes(data.previewsBytes + data.transcodesBytes)}</dd>
      </div>
      <div>
        <dt>Session total</dt>
        <dd>
          {formatTransferBytes(
            data.originalsBytes +
              (data.extractedBytes ?? 0) +
              data.previewsBytes +
              data.transcodesBytes,
          )}
        </dd>
      </div>
      {data.disk && (
        <div>
          <dt>Reserved on volume (separate)</dt>
          <dd>{formatTransferBytes(data.disk.reservedBytes)}</dd>
        </div>
      )}
    </dl>
  );
}
