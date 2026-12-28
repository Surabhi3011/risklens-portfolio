import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { assetLabel, reasonText, type ReviewedAsset } from '../lib/exposurePortfolio';
import styles from './PriorityList.module.css';
import { ShowAll } from './ShowAll';
import { StatusPill } from './StatusPill';

interface PriorityListProps {
  items: readonly ReviewedAsset[];
  onSelect: (assetId: string) => void;
}

const LIMIT = 7;

/** Ordered by status, then lease end, then rent. The reason is given in words; there is no hidden score. */
export function PriorityList({ items, onSelect }: PriorityListProps) {
  const [expanded, setExpanded] = useState(false);
  if (items.length === 0) return <p className={styles.empty}>No buildings need attention.</p>;
  return (
    <>
    <ol className={styles.list}>
      {(expanded ? items : items.slice(0, LIMIT)).map((r, i) => (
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
            <ChevronRight className={styles.chevron} size={16} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ol>
      <ShowAll
        total={items.length}
        limit={LIMIT}
        expanded={expanded}
        onToggle={() => {
          setExpanded(!expanded);
        }}
      />
    </>
  );
}
