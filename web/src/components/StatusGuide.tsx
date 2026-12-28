import { STATUS_ORDER } from '../lib/exposurePortfolio';
import { EXPOSURE_NOTE } from '../lib/labels';
import styles from './StatusGuide.module.css';
import { StatusPill } from './StatusPill';

export function StatusGuide() {
  return (
    <details className={styles.guide}>
      <summary>What do these labels mean?</summary>
      <dl>
        {STATUS_ORDER.map((s) => (
          <div key={s}>
            <dt>
              <StatusPill status={s} />
            </dt>
            <dd>{EXPOSURE_NOTE[s]}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
