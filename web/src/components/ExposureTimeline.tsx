import { useState } from 'react';
import { assetLabel, type ReviewedAsset, TIMELINE_YEARS, timelinePosition } from '../lib/exposurePortfolio';
import { proposedRule } from '../lib/exposure';
import { formatDate } from '../lib/format';
import { EXPOSURE_LABEL } from '../lib/labels';
import type { Rules } from '../types';
import styles from './ExposureTimeline.module.css';
import { ShowAll } from './ShowAll';
import { StatusPill } from './StatusPill';

const LIMIT = 10;

type Kind = 'lease' | 'epc';

function Marker({ kind }: { kind: Kind }) {
  return (
    <svg className={styles.marker} viewBox="0 0 12 12" aria-hidden="true">
      {kind === 'lease' ? <path className={styles.lease} d="M6 1 11 6 6 11 1 6Z" /> : <circle className={styles.epc} cx="6" cy="6" r="4.5" />}
    </svg>
  );
}

/** One row per building: when its lease ends and its EPC expires, against the proposed 2031 rule. */
export function ExposureTimeline({ reviewed, rules, onSelect }: { reviewed: readonly ReviewedAsset[]; rules: Rules; onSelect: (id: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const rulePos = timelinePosition(proposedRule(rules).deadline);
  const ruleStyle = { left: `${String((rulePos.side === 'in' ? rulePos.fraction : 1) * 100)}%` };

  return (
    <div className={styles.chart}>
      <ul className={styles.legend}>
        <li>
          <Marker kind="lease" /> Lease ends
        </li>
        <li>
          <Marker kind="epc" /> EPC expires
        </li>
        <li>
          <span className={styles.ruleKey} aria-hidden="true" /> Proposed rule, from 2031
        </li>
      </ul>
      <div className={styles.axis} aria-hidden="true">
        <span />
        <span className={styles.years}>
          {TIMELINE_YEARS.map((y) => (
            <span key={y}>{y}</span>
          ))}
        </span>
      </div>
      <ul className={styles.rows}>
        {(expanded ? reviewed : reviewed.slice(0, LIMIT)).map((r) => {
          const { asset, exposure } = r;
          const dates: { kind: Kind; date: string; text: string }[] = [];
          if (asset.lease_end) dates.push({ kind: 'lease', date: asset.lease_end, text: `Lease ends ${formatDate(asset.lease_end)}` });
          if (exposure.certificate_expiry) {
            const verb = exposure.certificate_expires_before_2031 === null ? 'expired' : 'expires';
            dates.push({ kind: 'epc', date: exposure.certificate_expiry, text: `EPC ${verb} ${formatDate(exposure.certificate_expiry)}` });
          }
          const placed = dates.map((d) => ({ ...d, pos: timelinePosition(d.date) }));
          const margin = (side: 'before' | 'after') =>
            placed
              .filter((d) => d.pos.side === side)
              .map((d) => (
                <span key={d.kind} className={styles.off} title={d.text}>
                  <Marker kind={d.kind} />
                  {d.date.slice(0, 4)}
                </span>
              ));
          return (
            <li key={asset.asset_id}>
              <button
                type="button"
                className={styles.row}
                aria-label={[assetLabel(asset), EXPOSURE_LABEL[exposure.status], ...dates.map((d) => d.text)].join('. ')}
                onClick={() => {
                  onSelect(asset.asset_id);
                }}
              >
                <span className={styles.name}>{assetLabel(asset)}</span>
                <span className={styles.before}>{margin('before')}</span>
                <span className={styles.track}>
                  <span className={styles.rule} style={ruleStyle} />
                  {placed.map(
                    (d) =>
                      d.pos.side === 'in' && (
                        <span key={d.kind} className={styles.point} style={{ left: `${String(d.pos.fraction * 100)}%` }} title={d.text}>
                          <Marker kind={d.kind} />
                        </span>
                      ),
                  )}
                </span>
                <span className={styles.after}>{margin('after')}</span>
                <span className={styles.status}>
                  <StatusPill status={exposure.status} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <ShowAll
        total={reviewed.length}
        limit={LIMIT}
        expanded={expanded}
        onToggle={() => {
          setExpanded(!expanded);
        }}
      />
    </div>
  );
}
