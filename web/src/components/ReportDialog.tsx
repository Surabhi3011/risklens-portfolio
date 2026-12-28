import { useEffect, useId, useRef, useState } from 'react';
import { isLogo, loadSettings, type ReportSettings, saveSettings } from '../lib/reportSettings';
import dialog from './BuildingDialog.module.css';
import styles from './ReportDialog.module.css';

interface ReportDialogProps {
  /** Building name for a one-page report. Null builds the full portfolio report. */
  building: string | null;
  /** Shown when the client name is left blank. */
  clientPlaceholder: string;
  toConfirm: number;
  onBuild: (settings: ReportSettings) => Promise<void>;
  onClose: () => void;
}

const MAX_LOGO_BYTES = 1024 * 1024;

export function ReportDialog({ building, clientPlaceholder, toConfirm, onBuild, onClose }: ReportDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [settings, setSettings] = useState<ReportSettings>(loadSettings);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  // Closing the native dialog first returns focus to the button that opened it, then onClose unmounts this.
  const close = (): void => ref.current?.close();

  const update = (change: Partial<ReportSettings>): void => {
    const next = { ...settings, ...change };
    setSettings(next);
    setMessage(saveSettings(next) ? null : 'This browser would not save these settings. They still apply to this report.');
  };

  const pickLogo = (file: File): void => {
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > MAX_LOGO_BYTES) {
      setMessage('Choose a PNG or JPEG logo of up to 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (isLogo(reader.result)) update({ logo: reader.result });
    };
    reader.readAsDataURL(file);
  };

  const build = async (): Promise<void> => {
    setBusy(true);
    try {
      await onBuild(settings);
      close();
    } catch (err) {
      setMessage(`Could not build the report: ${err instanceof Error ? err.message : String(err)}`);
      setBusy(false);
    }
  };

  return (
    <dialog ref={ref} className={`${dialog.dialog} ${styles.narrow}`} aria-labelledby={`${id}-title`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void build();
        }}
      >
        <header className={dialog.head}>
          <h2 id={`${id}-title`} className={dialog.title}>
            {building === null ? 'Build the report' : `One-page report: ${building}`}
          </h2>
          <button type="button" className={dialog.close} onClick={close} aria-label="Close report settings">
            ✕
          </button>
        </header>
        <div className={`${dialog.body} ${styles.fields}`}>
          <label>
            Client name
            <input
              type="text"
              maxLength={80}
              value={settings.clientName}
              placeholder={clientPlaceholder}
              onChange={(e) => {
                update({ clientName: e.target.value });
              }}
            />
          </label>
          <label>
            Prepared by
            <input
              type="text"
              maxLength={80}
              value={settings.preparedBy}
              onChange={(e) => {
                update({ preparedBy: e.target.value });
              }}
            />
          </label>
          <label>
            Logo (PNG or JPEG, up to 1 MB)
            <input
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) pickLogo(f);
              }}
            />
          </label>
          {settings.logo && (
            <p className={styles.logo}>
              <img src={settings.logo} alt="Your logo" />
              <button
                type="button"
                className={dialog.secondary}
                onClick={() => {
                  update({ logo: null });
                }}
              >
                Remove logo
              </button>
            </p>
          )}
          <label>
            Accent colour
            <input
              type="color"
              value={settings.accent}
              onChange={(e) => {
                update({ accent: e.target.value });
              }}
            />
          </label>
          <p className={dialog.muted}>Your logo, colour and “prepared by” are kept in this browser. The client name is not saved. Nothing is uploaded to us.</p>
          {building === null && toConfirm > 0 && (
            <p>
              {toConfirm} {toConfirm === 1 ? 'building still needs' : 'buildings still need'} a certificate confirmed. The
              report will list {toConfirm === 1 ? 'it' : 'them'} as unmatched.
            </p>
          )}
          {message && (
            <p className={styles.message} role="alert">
              {message}
            </p>
          )}
        </div>
        <footer className={dialog.foot}>
          <button type="button" className={dialog.secondary} onClick={close}>
            Cancel
          </button>
          <button type="submit" className={dialog.primary} disabled={busy}>
            {busy ? 'Building…' : 'Download PDF'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
