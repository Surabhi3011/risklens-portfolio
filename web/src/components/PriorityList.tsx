import { assetLabel, reasonText, type ReviewedAsset } from '../lib/exposurePortfolio';
import styles from './PriorityList.module.css';
import { StatusPill } from './StatusPill';

interface PriorityListProps {
  items: readonly ReviewedAsset[];
  onSelect: (assetId: string) => void;
}

/** Ordered by status, then lease end, then rent. The reason is given in words; there is no hidden score. */
export function PriorityList({ items, onSelect }: PriorityListProps) {
  if (items.length === 0) return <p className={styles.empty}>No buildings need attention.</p>;
  return (
    <ol className={styles.list}>
      {items.map((r, i) => (
        <li key={r.asset.asset_id}>
          <button
            type="button"
            className={styles.row}
            onClick={() => {
              onSelect(r.asset.asset_id);
            }}
          >
            <span className={styles.rank} aria-hidden="true">
              {i + 1}
            </span>
            <span className={styles.text}>
              <span className={styles.name}>{assetLabel(r.asset)}</span>
              <span className={styles.reason}>{reasonText(r)}</span>
            </span>
            <StatusPill status={r.exposure.status} />
          </button>
        </li>
      ))}
    </ol>
  );
}
