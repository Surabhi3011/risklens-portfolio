import { useId } from 'react';
import { budgetRange, type Rates, type ReviewedAsset } from '../lib/exposurePortfolio';
import { formatGbpCompact, formatInt } from '../lib/format';
import styles from './BudgetPanel.module.css';

interface BudgetPanelProps {
  reviewed: readonly ReviewedAsset[];
  rates: Rates;
  onChange: (rates: Rates) => void;
}

const toRate = (v: string): number | null => {
  const n = Number(v);
  return v.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null;
};

/** The rate always comes from the user: RiskLens has no commercial cost figure to offer. */
export function BudgetPanel({ reviewed, rates, onChange }: BudgetPanelProps) {
  const id = useId();
  const { areaM2, range } = budgetRange(reviewed, rates);
  const reversed = rates.low !== null && rates.high !== null && rates.low > rates.high;
  const field = (key: keyof Rates, label: string) => (
    <label className={styles.field} htmlFor={`${id}-${key}`}>
      {label}
      <input
        id={`${id}-${key}`}
        type="number"
        min={0}
        inputMode="decimal"
        defaultValue={rates[key] ?? ''}
        aria-describedby={`${id}-result`}
        onChange={(e) => {
          onChange({ ...rates, [key]: toRate(e.target.value) });
        }}
      />
    </label>
  );
  return (
    <div className={styles.panel}>
      <div className={styles.fields}>
        {field('low', 'Low £/m²')}
        {field('high', 'High £/m²')}
      </div>
      <p className={styles.result} id={`${id}-result`} role="status">
        {range ? (
          <strong>
            {formatGbpCompact(range[0])} to {formatGbpCompact(range[1])}
          </strong>
        ) : reversed ? (
          'The low rate is above the high rate.'
        ) : (
          'Enter your surveyor’s rate'
        )}
      </p>
      <p className={styles.note}>
        For {formatInt(areaM2)} m² of exposed floor area on certificates. RiskLens does not supply a cost per m².
      </p>
    </div>
  );
}
