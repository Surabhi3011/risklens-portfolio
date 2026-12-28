import { ArrowLeftRight, FileSpreadsheet, FileText, ScanSearch, Upload } from 'lucide-react';
import { brand } from '../config/brand';
import styles from './Header.module.css';

interface HeaderProps {
  /** The V1 residential demo rather than the commercial review. */
  residential?: boolean;
  onSwitchView?: () => void;
  onContact?: () => void;
  /** Residential view only. */
  asOf?: string | null;
  uploaded?: boolean;
  onUpload?: () => void;
  onExportCsv?: () => void;
  onExportPdf?: () => void;
  /** Commercial view: opens the report settings. */
  onReport?: () => void;
  exporting?: boolean;
}

const ICON = { size: 16, strokeWidth: 2, 'aria-hidden': true } as const;

export function Header({ residential = false, onSwitchView, onContact, asOf = null, uploaded = false, onUpload, onExportCsv, onExportPdf, onReport, exporting = false }: HeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <div className={styles.brandBlock}>
          <span className={styles.mark} aria-hidden="true">
            <ScanSearch size={18} strokeWidth={2.25} />
          </span>
          <div className={styles.titles}>
            <h1 className={styles.brand}>{brand.name}</h1>
            <p className={styles.tagline}>{residential ? brand.residentialTagline : brand.tagline}</p>
          </div>
        </div>

        {/* The commercial view shows its source and data date in the banner below. */}
        {residential && (
          <div className={styles.meta}>
            <span className={`${styles.badge} ${uploaded ? styles.badgeUpload : ''}`}>
              <span className={styles.dot} aria-hidden="true" />
              {uploaded ? 'Uploaded portfolio' : 'Demo portfolio'}
            </span>
            <span className={styles.asOf}>Rules as of {asOf ?? '…'}</span>
          </div>
        )}

        <div className={styles.actions}>
          {!residential && (
            <a className={styles.link} href={`${import.meta.env.BASE_URL}sample-report.pdf`} target="_blank" rel="noreferrer">
              <FileText {...ICON} />
              <span>Sample report</span>
            </a>
          )}
          {onSwitchView && (
            <button type="button" className={styles.link} onClick={onSwitchView}>
              <ArrowLeftRight {...ICON} />
              <span>{residential ? 'Commercial review' : 'Residential demo'}</span>
            </button>
          )}
          {onContact && (
            <a
              className={styles.link}
              href="?view=contact"
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey || e.shiftKey) return; // let the browser open a new tab
                e.preventDefault(); // switch in place, so an uploaded portfolio isn't lost
                onContact();
              }}
            >
              Contact
            </a>
          )}
          {(onExportCsv ?? onExportPdf) && (
            <span className={styles.group} role="group" aria-label="Export the current selection">
              {onExportCsv && (
                <button type="button" className={styles.ghost} onClick={onExportCsv}>
                  <FileSpreadsheet {...ICON} />
                  <span>Export CSV</span>
                </button>
              )}
              {onExportPdf && (
                <button type="button" className={styles.ghost} onClick={onExportPdf} disabled={exporting}>
                  <FileText {...ICON} />
                  <span>{exporting ? 'Building PDF…' : 'Export PDF'}</span>
                </button>
              )}
            </span>
          )}
          {onReport && (
            <button type="button" className={styles.ghost} onClick={onReport}>
              <FileText {...ICON} />
              <span>Build report</span>
            </button>
          )}
          {onUpload && (
            <button type="button" className={styles.primary} onClick={onUpload}>
              <Upload {...ICON} />
              <span>Upload portfolio</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
