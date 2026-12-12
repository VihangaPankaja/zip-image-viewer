import type { Dispatch, SetStateAction } from "react";
import type { KeyboardSettings } from "../features/workspace/settingsStorage";
type KeyboardConfigurationProps = {
  keyboardSettings: KeyboardSettings;
  setKeyboardSettings: Dispatch<SetStateAction<KeyboardSettings>>;
  clampNumber: (value: string, min: number, max: number, fallback: number) => number;
};
export function KeyboardConfiguration(props: KeyboardConfigurationProps) {
  const { keyboardSettings, setKeyboardSettings } = props;
  return (
    <fieldset className="settings-group">
      <legend>Keyboard shortcuts</legend>
      <label className="toggle-row">
        <input
          type="checkbox"
          checked={keyboardSettings.singleKeys !== false}
          onChange={(event) => {
            const singleKeys = event.currentTarget.checked;
            setKeyboardSettings((current) => ({ ...current, singleKeys }));
          }}
        />
        Enable single-key shortcuts
      </label>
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
