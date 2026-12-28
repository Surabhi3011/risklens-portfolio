import { FileSpreadsheet, FileText } from 'lucide-react';
import { brand } from '../config/brand';
import { ILLUSTRATIVE_NOTE } from '../config/legal';
import { formatDate } from '../lib/format';
import type { CommercialSource } from '../state/commercialStore';
import styles from './ConfirmBanner.module.css';

interface ConfirmBannerProps {
  source: CommercialSource;
  asOf: string;
  toConfirm: number;
  onConfirm: () => void;
  onBackToSample: () => void;
  onExportCsv: () => void;
  onReport: () => void;
}

/** What is being shown, and how many buildings still need their certificate confirmed. */
export function ConfirmBanner({ source, asOf, toConfirm, onConfirm, onBackToSample, onExportCsv, onReport }: ConfirmBannerProps) {
  return (
    <section className={styles.banner} aria-label="Portfolio shown">
      <p className={styles.text}>
        {source.kind === 'sample' ? (
          <>
            <strong>{brand.sampleOwner}</strong>. {ILLUSTRATIVE_NOTE}
          </>
        ) : (
          <>
            <strong>{source.fileName}</strong>. Your file is processed in your browser and is not uploaded to us.
            {source.skippedResidential > 0 && ` ${String(source.skippedResidential)} residential rows were skipped.`}{' '}
            <button type="button" className={styles.back} onClick={onBackToSample}>
              Back to the sample
            </button>
          </>
        )}{' '}
        Certificate data as of {formatDate(asOf)}.
      </p>
      <div className={styles.actions}>
      {toConfirm > 0 && (
        <button type="button" className={styles.confirm} onClick={onConfirm}>
          <span role="status">
            Choose certificates for {toConfirm} {toConfirm === 1 ? 'building' : 'buildings'}
          </span>
          <span aria-hidden="true"> →</span>
        </button>
      )}
        <button type="button" className={styles.action} onClick={onExportCsv}>
          <FileSpreadsheet size={16} aria-hidden="true" /> Export CSV
        </button>
        <button type="button" className={styles.action} onClick={onReport}>
          <FileText size={16} aria-hidden="true" /> Build report
        </button>
      </div>
    </section>
  );
}
