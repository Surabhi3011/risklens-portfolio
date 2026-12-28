import styles from './ShowAll.module.css';

/** Toggle under a shortened list. Renders nothing when the whole list already fits. */
export function ShowAll({ total, limit, expanded, onToggle }: { total: number; limit: number; expanded: boolean; onToggle: () => void }) {
  if (total <= limit) return null;
  return (
    <button type="button" className={styles.more} aria-expanded={expanded} onClick={onToggle}>
      {expanded ? 'Show fewer' : `Show all ${String(total)} buildings`}
    </button>
  );
}
