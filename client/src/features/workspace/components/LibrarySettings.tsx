import { useState } from "react";
import type { LibraryPolicy } from "../../../../../shared/contracts";

type Props = {
  policy: LibraryPolicy;
  protectedSource: boolean;
  originalExpired: boolean;
  busy: boolean;
  save: (_policy: LibraryPolicy) => void;
};

function localTime(time: number) {
  const date = new Date(time);
  return new Date(time - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function LibrarySettings({ policy, protectedSource, originalExpired, busy, save }: Props) {
  const [name, setName] = useState(policy.name);
  const [pinned, setPinned] = useState(policy.pinned);
  const [keep, setKeep] = useState(!policy.expiresAt);
  const [expiry, setExpiry] = useState(() =>
    localTime(policy.expiresAt ?? Date.now() + 7 * 86400000),
  );
  const [expire, setExpire] = useState(originalExpired ? "both" : policy.expire);
  return (
    <form
      className="library-settings"
      onSubmit={(event) => {
        event.preventDefault();
        save({
          name: name.trim(),
          pinned,
          expire,
          expiresAt: keep ? null : new Date(expiry).getTime(),
        });
      }}
    >
      <label>
        Library name
        <input
          type="text"
          required
          maxLength={120}
          value={name}
          disabled={busy}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="library-options">
        <label className="storage-pin">
          <input
            type="checkbox"
            checked={keep}
            disabled={busy}
            onChange={(e) => setKeep(e.target.checked)}
          />
          Keep library indefinitely
        </label>
        <label className="storage-pin">
          <input
            type="checkbox"
            checked={pinned}
            disabled={busy}
            onChange={(e) => setPinned(e.target.checked)}
          />
          Pin library
        </label>
      </div>
      {originalExpired ? <p>Original expired. Only the published files remain.</p> : null}
      {!keep ? (
        <ExpiryFields
          {...{ expiry, setExpiry, expire, setExpire, protectedSource, originalExpired, busy }}
        />
      ) : null}
      <p>
        {pinned
          ? "Pinned libraries survive restart and skip automatic cleanup."
          : keep
            ? "Files stay until you delete them. Turn off Keep library to set an expiry."
            : "Idle files will be permanently deleted after expiry."}{" "}
        {!keep && expire === "original"
          ? "You won’t be able to extract more files."
          : !keep && expire === "extracted"
            ? "Retry in Downloads to rebuild from the original."
            : null}
      </p>
      <button className="primary-button" type="submit" disabled={busy || !name.trim()}>
        {!keep && !pinned ? "Save deletion schedule" : "Save library"}
      </button>
    </form>
  );
}

function ExpiryFields({
  expiry,
  setExpiry,
  expire,
  setExpire,
  protectedSource,
  originalExpired,
  busy,
}: Pick<Props, "protectedSource" | "originalExpired" | "busy"> & {
  expiry: string;
  setExpiry: (_value: string) => void;
  expire: LibraryPolicy["expire"];
  setExpire: (_value: LibraryPolicy["expire"]) => void;
}) {
  return (
    <div className="library-options">
      <label>
        Expire after (local time)
        <input
          type="datetime-local"
          required
          value={expiry}
          disabled={busy}
          onChange={(e) => setExpiry(e.target.value)}
        />
      </label>
      {!originalExpired ? (
        <label>
          Delete on expiry
          <select
            value={expire}
            disabled={busy}
            onChange={(e) => setExpire(e.target.value as LibraryPolicy["expire"])}
          >
            <option value="both">Entire library</option>
            <option value="extracted">Extracted files only</option>
            {!protectedSource ? <option value="original">Original only</option> : null}
          </select>
        </label>
      ) : null}
    </div>
  );
}
