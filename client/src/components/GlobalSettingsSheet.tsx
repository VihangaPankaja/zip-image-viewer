import { BrowserPreferencesReset } from "./BrowserPreferencesReset";
import { useState, type Dispatch, type SetStateAction } from "react";
import { useModalDialog } from "../hooks/useModalDialog";
import { AppearanceConfiguration } from "./AppearanceConfiguration";
import type { Accent, DarkSurface, ThemePreference } from "../hooks/useLocalStorageSettings";
import type { DownloadSettings } from "../lib/appConstants";
import type { KeyboardSettings, ExplorerColumns } from "../features/workspace/settingsStorage";
import { CustomDropdown } from "./Common/CustomDropdown";
import { TorrentBandwidthSettings } from "./TorrentBandwidthSettings";
import type { TorrentLimits } from "../../../shared/contracts";

type DropdownOption = {
  label: string;
  value: number | string;
};

type GlobalSettingsSheetProps = {
  onResetDevicePreferences?: () => void;
  accent: Accent;
  setAccent: (value: Accent) => void;
  accentSaveError: boolean;
  darkSurface: DarkSurface;
  setDarkSurface: (value: DarkSurface) => void;
  theme: ThemePreference;
  setTheme: (value: ThemePreference) => void;
  maxConcurrent: number;
  onSetConcurrency: (value: number) => Promise<void>;
  torrentLimits: TorrentLimits;
  onSetTorrentLimits: (limits: TorrentLimits) => Promise<void>;
  settingsOpen: boolean;
  setSettingsOpen: (value: boolean) => void;
  downloadSettings: DownloadSettings;
  setDownloadSettings: Dispatch<SetStateAction<DownloadSettings>>;
  normalizeDownloadSettings: (value: unknown) => DownloadSettings;
  sortMode: string;
  setSortMode: (value: string) => void;
  sortOptions: DropdownOption[];
  previewQuality: string;
  setPreviewQuality: (value: string) => void;
  previewQualityOptions: DropdownOption[];
  videoTranscodeQuality: string;
  setVideoTranscodeQuality: (value: string) => void;
  videoTranscodeQualityOptions: DropdownOption[];
  keyboardSettings: KeyboardSettings;
  setKeyboardSettings: Dispatch<SetStateAction<KeyboardSettings>>;
  explorerColumns: ExplorerColumns;
  setExplorerColumns: Dispatch<SetStateAction<ExplorerColumns>>;
  downloadThreadModeOptions: DropdownOption[];
  downloadRetryOptions: DropdownOption[];
  clampNumber: (value: string, min: number, max: number, fallback: number) => number;
};

type DownloadUpdateProps = Pick<
  GlobalSettingsSheetProps,
  "normalizeDownloadSettings" | "setDownloadSettings"
>;
type DownloadConfigurationProps = DownloadUpdateProps &
  Pick<
    GlobalSettingsSheetProps,
    | "downloadRetryOptions"
    | "downloadSettings"
    | "downloadThreadModeOptions"
    | "maxConcurrent"
    | "onSetConcurrency"
  >;
type PreviewConfigurationProps = Pick<
  GlobalSettingsSheetProps,
  | "previewQuality"
  | "previewQualityOptions"
  | "setPreviewQuality"
  | "setSortMode"
  | "setVideoTranscodeQuality"
  | "sortMode"
  | "sortOptions"
  | "videoTranscodeQuality"
  | "videoTranscodeQualityOptions"
>;
type KeyboardConfigurationProps = Pick<
  GlobalSettingsSheetProps,
  "clampNumber" | "keyboardSettings" | "setKeyboardSettings"
>;
type ToggleConfigurationProps = Pick<
  GlobalSettingsSheetProps,
  "explorerColumns" | "setExplorerColumns"
>;

function updateDownloadSettings(props: DownloadUpdateProps, patch: Record<string, unknown>) {
  props.setDownloadSettings((current) => props.normalizeDownloadSettings({ ...current, ...patch }));
}

function SettingsHeader({ setSettingsOpen }: Pick<GlobalSettingsSheetProps, "setSettingsOpen">) {
  return (
    <div className="panel-header">
      <div className="panel-title-group">
        <h2 id="global-settings-title">Settings</h2>
      </div>
      <button
        className="ghost-button compact-button"
        type="button"
        onClick={() => setSettingsOpen(false)}
      >
        Close
      </button>
    </div>
  );
}

function ConcurrencyConfiguration(
  props: Pick<GlobalSettingsSheetProps, "maxConcurrent" | "onSetConcurrency">,
) {
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  async function setConcurrency(value: number) {
    setIsSaving(true);
    setSaveError("");
    try {
      await props.onSetConcurrency(value);
    } catch {
      setSaveError("Could not update concurrent downloads. Try again.");
    } finally {
      setIsSaving(false);
    }
  }
  return (
    <>
      <label className="input-shell">
        <span className="input-label">Concurrent downloads</span>
        <select
          value={props.maxConcurrent}
          disabled={isSaving}
          onChange={(event) => void setConcurrency(Number(event.target.value))}
        >
          {[1, 2, 3, 4, 5, 6, 7, 8].map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      <p className="settings-hint">Maximum active transfers across this server.</p>
      {saveError ? <p role="alert">{saveError}</p> : null}
    </>
  );
}

function DownloadConfiguration(props: DownloadConfigurationProps) {
  const { downloadSettings } = props;
  return (
    <fieldset className="settings-group">
      <legend>Downloads</legend>
      <p className="settings-hint">
        The remaining defaults apply to new downloads added from this browser.
      </p>
      <p className="settings-hint">
        Thread controls below apply to HTTP downloads only. Torrent peers and file priority are
        managed separately.
      </p>
      <CustomDropdown
        id="settings-download-thread-mode"
        label="Thread mode"
        value={downloadSettings.threadMode}
        options={props.downloadThreadModeOptions}
        onChange={(value) => updateDownloadSettings(props, { threadMode: value })}
      />
      <label className="input-shell">
        <span className="input-label">Thread count</span>
        <input
          type="number"
          min="1"
          max="8"
          value={downloadSettings.threadCount}
          disabled={!downloadSettings.enableMultithread || downloadSettings.threadMode === "single"}
          onChange={(event) =>
            updateDownloadSettings(props, {
              threadCount: event.target.value,
            })
          }
        />
      </label>
      <CustomDropdown
        id="settings-download-max-retries"
        label="Max retries"
        value={downloadSettings.maxRetries}
        options={props.downloadRetryOptions}
        onChange={(value) => updateDownloadSettings(props, { maxRetries: value })}
      />
      <label className="toggle-row">
        <input
          type="checkbox"
          checked={props.downloadSettings.enableMultithread}
          onChange={(event) =>
            updateDownloadSettings(props, {
              enableMultithread: event.target.checked,
            })
          }
        />
        <span>Enable multithread</span>
      </label>
      <label className="toggle-row">
        <input
          type="checkbox"
          checked={props.downloadSettings.enableResume}
          onChange={(event) =>
            updateDownloadSettings(props, {
              enableResume: event.target.checked,
            })
          }
        />
        <span>Enable resume</span>
      </label>
    </fieldset>
  );
}

function PreviewConfiguration(props: PreviewConfigurationProps) {
  return (
    <fieldset className="settings-group">
      <legend>Preview and explorer</legend>
      <CustomDropdown
        id="settings-sort-mode"
        label="Default sort"
        value={props.sortMode}
        options={props.sortOptions}
        onChange={(value) => props.setSortMode(String(value))}
      />
      <CustomDropdown
        id="settings-preview-quality"
        label="Default preview quality"
        value={props.previewQuality}
        options={props.previewQualityOptions}
        onChange={(value) => props.setPreviewQuality(String(value))}
      />
      <CustomDropdown
        id="settings-video-transcode-quality"
        label="Video transcode quality"
        value={props.videoTranscodeQuality}
        options={props.videoTranscodeQualityOptions}
        onChange={(value) => props.setVideoTranscodeQuality(String(value))}
      />
    </fieldset>
  );
}

function KeyboardConfiguration(props: KeyboardConfigurationProps) {
  const { keyboardSettings, setKeyboardSettings } = props;
  return (
    <fieldset className="settings-group">
      <legend>Keyboard shortcuts</legend>
      <label className="input-shell">
        <span className="input-label">Seek jump seconds</span>
        <input
          type="number"
          min="1"
          max="30"
          value={keyboardSettings.jumpSeconds}
          onChange={(event) =>
            setKeyboardSettings((current) => ({
              ...current,
              jumpSeconds: props.clampNumber(event.target.value, 1, 30, 5),
            }))
          }
        />
      </label>
      <label className="input-shell">
        <span className="input-label">Speed step</span>
        <input
          key={keyboardSettings.rateStep}
          type="number"
          min="0.05"
          max="1"
          step="0.05"
          defaultValue={keyboardSettings.rateStep}
          onBlur={(event) => {
            // Leave partial input (such as "0.") alone until editing ends.
            const input = event.currentTarget;
            const value = input.valueAsNumber;
            const rateStep = Number.isFinite(value)
              ? Math.max(Number(input.min), Math.min(Number(input.max), value))
              : keyboardSettings.rateStep;
            input.value = String(rateStep);
            if (rateStep !== keyboardSettings.rateStep)
              setKeyboardSettings((current) => ({ ...current, rateStep }));
          }}
        />
      </label>
    </fieldset>
  );
}

const EXPLORER_COLUMN_OPTIONS: Array<{
  key: keyof ExplorerColumns;
  label: string;
}> = [
  { key: "type", label: "Show Type column" },
  { key: "size", label: "Show Size column" },
  { key: "date", label: "Show Date column" },
  { key: "path", label: "Show Path column" },
];

function ToggleConfiguration(props: ToggleConfigurationProps) {
  return (
    <fieldset className="settings-group">
      <legend>Visible columns</legend>
      {EXPLORER_COLUMN_OPTIONS.map(({ key, label }) => (
        <label className="toggle-row" key={key}>
          <input
            type="checkbox"
            checked={props.explorerColumns[key]}
            onChange={(event) =>
              props.setExplorerColumns((current) => ({
                ...current,
                [key]: event.target.checked,
              }))
            }
          />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function GlobalSettingsSheet(props: GlobalSettingsSheetProps) {
  const dialogRef = useModalDialog(props.settingsOpen);
  if (!props.settingsOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog"
      aria-labelledby="global-settings-title"
      onClose={() => props.setSettingsOpen(false)}
    >
      <div className="settings-sheet">
        <SettingsHeader setSettingsOpen={props.setSettingsOpen} />
        <div className="download-settings-grid">
          <AppearanceConfiguration {...props} />
          <DownloadConfiguration {...props} />
          <fieldset className="settings-group">
            <legend>Server transfers</legend>
            <ConcurrencyConfiguration {...props} />
          </fieldset>
          <TorrentBandwidthSettings
            key={`${props.torrentLimits.downloadBytesPerSec}-${props.torrentLimits.uploadBytesPerSec}`}
            {...props}
          />
          <PreviewConfiguration {...props} />
          <KeyboardConfiguration {...props} />
          <ToggleConfiguration {...props} />
          {props.onResetDevicePreferences ? (
            <BrowserPreferencesReset onReset={props.onResetDevicePreferences} />
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
