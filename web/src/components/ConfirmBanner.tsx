import type { CommercialSource } from '../state/commercialStore';
import styles from './ConfirmBanner.module.css';

interface ConfirmBannerProps {
  source: CommercialSource;
  total: number;
  toConfirm: number;
  onConfirm: () => void;
}

/** What is being shown, and how many buildings still need their certificate confirmed. */
export function ConfirmBanner({ source, total, toConfirm, onConfirm }: ConfirmBannerProps) {
  return (
    <section className={styles.banner} aria-label="Portfolio shown">
      <p className={styles.text}>
        {source.kind === 'upload' && (
          <>
            <strong>{source.fileName}</strong>. Your file is processed in your browser and is not uploaded to us.
            {source.skippedResidential > 0 && ` ${String(source.skippedResidential)} residential rows were skipped.`}
          </>
        )}
      </p>
      {toConfirm > 0 && (
        <button type="button" className={styles.confirm} onClick={onConfirm}>
          <span role="status">
            {toConfirm} of {total} need confirming
          </span>
          <span aria-hidden="true"> →</span>
        </button>
      )}
    </section>
  );
}
