import Papa from 'papaparse';
import { useEffect, useId, useRef, useState } from 'react';
import { decodeCsv, MAX_FILE_BYTES, MAX_ROWS, type PortfolioRow, type ValidationResult, validateUpload } from '../lib/validateUpload';
import styles from './UploadDialog.module.css';

interface UploadDialogProps {
  /** Copy, columns and sample file for the V1 residential demo instead of the commercial review. */
  residential?: boolean;
  open: boolean;
  onClose: () => void;
  /** Enrich the valid rows. Rejects with an error to show in the dialog. */
  onSubmit: (rows: PortfolioRow[], fileName: string) => Promise<void>;
}

const DATA = `${import.meta.env.BASE_URL}data/`;

const COMMON_SPEC: [string, string, string][] = [
  ['asset_id', 'Yes', 'Your reference, unique per row'],
  ['tenure', 'Yes', 'rented or owner_occupied (EPC rules apply to rented)'],
  ['uprn', 'Preferred', 'Unique Property Reference Number, digits only'],
  ['postcode', 'If no UPRN', 'UK postcode'],
];
const RESIDENTIAL_SPEC: typeof COMMON_SPEC = [
  ...COMMON_SPEC,
  ['use', 'No', 'residential or commercial (blank means commercial)'],
  ['floor_area_m2', 'No', 'Overrides the EPC floor area'],
  ['value_gbp', 'No', 'Overrides the house price index estimate'],
];
const COMMERCIAL_SPEC: typeof COMMON_SPEC = [
  ...COMMON_SPEC,
  ['asset_name', 'No', 'The name to show in the report'],
  ['building_area_m2', 'No', 'Floor area of the whole building, not one unit'],
  ['annual_rent_gbp', 'No', 'Current annual rent'],
  ['lease_end', 'No', '2028-03-24 or 24/03/2028'],
  ['use', 'No', 'Blank means commercial. Residential rows are skipped'],
];
const ERRORS_SHOWN = 50;

type State =
  | { kind: 'empty' }
  | { kind: 'parsing'; fileName: string }
  | { kind: 'failed'; fileName: string; message: string }
  | { kind: 'done'; fileName: string; result: ValidationResult };

export function UploadDialog({ residential = false, open, onClose, onSubmit }: UploadDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [state, setState] = useState<State>({ kind: 'empty' });
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const handleFile = async (file: File): Promise<void> => {
    setSubmitError(null);
    if (file.size > MAX_FILE_BYTES) {
      setState({ kind: 'failed', fileName: file.name, message: 'The file is larger than 5 MB.' });
      return;
    }
    setState({ kind: 'parsing', fileName: file.name });
    try {
      const res = Papa.parse<Record<string, string>>(decodeCsv(await file.arrayBuffer()), {
        header: true,
        skipEmptyLines: 'greedy',
        transformHeader: (h) => h.trim(),
      });
      setState({ kind: 'done', fileName: file.name, result: validateUpload(res.meta.fields ?? [], res.data) });
    } catch (e) {
      setState({ kind: 'failed', fileName: file.name, message: e instanceof Error ? e.message : String(e) });
    }
  };

  const result = state.kind === 'done' ? state.result : null;
  const canSubmit = result !== null && result.rows.length > 0 && result.errors.length === 0 && !busy;

  const submit = async (): Promise<void> => {
    if (!canSubmit || state.kind !== 'done') return;
    setBusy(true);
    setSubmitError(null);
    try {
      await onSubmit(result.rows, state.fileName);
      setState({ kind: 'empty' });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby={titleId} onClose={onClose}>
      <header className={styles.head}>
        <h2 id={titleId} className={styles.title}>
          Upload a portfolio
        </h2>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close upload dialog">
          ✕
        </button>
      </header>

      <div className={styles.body}>
        <p className={styles.privacy}>
          Your file is processed in your browser and is not uploaded to us.
        </p>

        <p className={styles.lead}>
          {residential ? (
            <>
              A CSV with one row per asset. Coverage is limited to the demo areas (York, Great Yarmouth, Westminster,
              Hammersmith and Fulham); other rows are flagged “not covered in demo”.{' '}
              <a className={styles.link} href={`${DATA}portfolio_sample.csv`} download="risklens_sample_portfolio.csv">
                Download the sample CSV
              </a>{' '}
              <span className={styles.muted}>(180 demo assets)</span>
            </>
          ) : (
            <>
              A CSV with one row per building, anywhere in England and Wales. Rows with a UPRN are matched directly.
              For the rest, you choose the right certificate from those over 1,000 m² at the postcode.{' '}
              <a className={styles.link} href={`${DATA}commercial_template.csv`} download="risklens_template.csv">
                Download a template
              </a>
            </>
          )}
        </p>

        <label
          className={`${styles.drop} ${dragging ? styles.dragging : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => {
            setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files[0];
            if (f) void handleFile(f);
          }}
        >
          <span className={styles.dropText}>Choose a CSV file or drop it here</span>
          <span className={styles.muted}>
            Up to {MAX_ROWS.toLocaleString('en-GB')} rows, 5 MB
          </span>
          <input
            type="file"
            accept=".csv,text/csv"
            className={styles.file}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
              e.target.value = '';
            }}
          />
        </label>

        <div aria-live="polite" className={styles.results}>
          {state.kind === 'parsing' && <p>Reading {state.fileName}…</p>}
          {state.kind === 'failed' && (
            <p className={styles.bad}>
              Could not read {state.fileName}: {state.message}
            </p>
          )}
          {state.kind === 'done' && result && (
            <>
              <p className={result.errors.length === 0 ? styles.good : styles.bad}>
                <strong>{state.fileName}</strong>: {result.totalRows} rows read · {result.rows.length} valid ·{' '}
                {result.errors.length} {result.errors.length === 1 ? 'problem' : 'problems'}
              </p>
              {result.warnings.map((w) => (
                <p key={w.message} className={styles.muted}>
                  {w.message}
                </p>
              ))}
              {result.errors.length > 0 && (
                <>
                  <p className={styles.muted}>Fix these in your file and choose it again.</p>
                  <div className={styles.errorsWrap}>
                    <table className={styles.errors}>
                      <thead>
                        <tr>
                          <th scope="col">Line</th>
                          <th scope="col">Column</th>
                          <th scope="col">Problem</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.errors.slice(0, ERRORS_SHOWN).map((e, i) => (
                          <tr key={`${String(e.line)}-${e.column ?? ''}-${String(i)}`}>
                            <td>{e.line === 0 ? 'File' : e.line}</td>
                            <td>{e.column ?? '—'}</td>
                            <td>{e.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {result.errors.length > ERRORS_SHOWN && (
                    <p className={styles.muted}>…and {result.errors.length - ERRORS_SHOWN} more.</p>
                  )}
                </>
              )}
            </>
          )}
        </div>

        <details className={styles.format}>
          <summary className={styles.summary}>Column format</summary>
            <table className={styles.spec}>
              <thead>
                <tr>
                  <th scope="col">Column</th>
                  <th scope="col">Required</th>
                  <th scope="col">Notes</th>
                </tr>
              </thead>
              <tbody>
                {(residential ? RESIDENTIAL_SPEC : COMMERCIAL_SPEC).map(([column, required, notes]) => (
                  <tr key={column}>
                    <td>{column}</td>
                    <td>{required}</td>
                    <td>{notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
        </details>
      </div>

      <footer className={styles.foot}>
        {submitError && (
          <p className={styles.bad} role="alert">
            Matching failed: {submitError}
          </p>
        )}
        {busy && <p className={styles.muted}>Matching against open data in your browser…</p>}
        <button type="button" className={styles.secondary} onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className={styles.primary}
          disabled={!canSubmit}
          onClick={() => {
            void submit();
          }}
        >
          {busy
            ? 'Matching…'
            : result && result.errors.length === 0
              ? `Match ${String(result.rows.length)} ${result.rows.length === 1 ? 'row' : 'rows'}`
              : 'Match rows'}
        </button>
      </footer>
    </dialog>
  );
}
