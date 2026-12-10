import { useRef, useState } from "react";
import type { TorrentLimits } from "../../../shared/contracts";

type Props = {
  torrentLimits: TorrentLimits;
  onSetTorrentLimits: (limits: TorrentLimits) => Promise<void>;
};

function matchesLimit(value: string, bytesPerSec: number) {
  return value.trim() !== "" && Number(value) * 1024 === bytesPerSec;
}

function useTorrentLimitsForm({ torrentLimits, onSetTorrentLimits }: Props) {
  const { downloadBytesPerSec, uploadBytesPerSec } = torrentLimits;
  const [download, setDownload] = useState(String(downloadBytesPerSec / 1024));
  const [upload, setUpload] = useState(String(uploadBytesPerSec / 1024));
  const [submission, setSubmission] = useState<{ limits: TorrentLimits; pending: boolean } | null>(
    null,
  );
  const [error, setError] = useState("");
  const pending = useRef(false);
  const [baseline, setBaseline] = useState(torrentLimits);
  const saving = submission?.pending ?? false;
  // Refresh inputs from new server values without remounting the focused controls.
  if (
    baseline.downloadBytesPerSec !== downloadBytesPerSec ||
    baseline.uploadBytesPerSec !== uploadBytesPerSec
  ) {
    const reflectsSubmission =
      submission?.limits.downloadBytesPerSec === downloadBytesPerSec &&
      submission.limits.uploadBytesPerSec === uploadBytesPerSec;
    setBaseline(torrentLimits);
    if (!reflectsSubmission || matchesLimit(download, downloadBytesPerSec)) {
      setDownload(String(downloadBytesPerSec / 1024));
    }
    if (!reflectsSubmission || matchesLimit(upload, uploadBytesPerSec)) {
      setUpload(String(uploadBytesPerSec / 1024));
    }
    if (!reflectsSubmission && !saving) setSubmission(null);
  }
  const editLimit = (setValue: (value: string) => void, value: string) => {
    setValue(value);
    if (!saving) setSubmission(null);
    setError("");
  };
  const save = async () => {
    if (pending.current) return;
    setSubmission(null);
    const down = Number(download);
    const up = Number(upload);
    if (
      !download.trim() ||
      !upload.trim() ||
      ![down, up].every((value) => Number.isInteger(value) && value >= 0 && value <= 1_048_576)
    ) {
      setError("Enter whole KiB/s values from 0 to 1048576.");
      return;
    }
    const limits = { downloadBytesPerSec: down * 1024, uploadBytesPerSec: up * 1024 };
    pending.current = true;
    setSubmission({ limits, pending: true });
    setError("");
    try {
      await onSetTorrentLimits(limits);
      setSubmission({ limits, pending: false });
    } catch {
      setSubmission(null);
      setError("Could not update torrent limits. Try again.");
    } finally {
      pending.current = false;
    }
  };
  return {
    download,
    upload,
    saving,
    saved:
      submission !== null &&
      !saving &&
      matchesLimit(download, submission.limits.downloadBytesPerSec) &&
      matchesLimit(upload, submission.limits.uploadBytesPerSec),
    error,
    save,
    editDownload: (value: string) => editLimit(setDownload, value),
    editUpload: (value: string) => editLimit(setUpload, value),
  };
}

export function TorrentBandwidthSettings(props: Props) {
  const { download, upload, saving, saved, error, save, editDownload, editUpload } =
    useTorrentLimitsForm(props);
  return (
    <fieldset className="settings-group">
      <legend>Torrent bandwidth</legend>
      <p className="settings-hint">
        Limits are shared across active torrents. Set 0 for unlimited. HTTP downloads are
        unaffected.
      </p>
      <label className="input-shell">
        <span className="input-label">Torrent download limit (KiB/s)</span>
        <input
          type="number"
          min="0"
          max="1048576"
          step="1"
          value={download}
          onChange={(event) => editDownload(event.currentTarget.value)}
        />
      </label>
      <label className="input-shell">
        <span className="input-label">Torrent upload limit (KiB/s)</span>
        <input
          type="number"
          min="0"
          max="1048576"
          step="1"
          value={upload}
          onChange={(event) => editUpload(event.currentTarget.value)}
        />
      </label>
      <button
        className="primary-button"
        type="button"
        aria-disabled={saving}
        onClick={() => void save()}
      >
        Save torrent limits
      </button>
      <p role="status" className="settings-hint">
        {saving ? "Saving torrent limits…" : saved ? "Torrent limits saved." : null}
      </p>
      {error ? <p role="alert">{error}</p> : null}
    </fieldset>
  );
}
