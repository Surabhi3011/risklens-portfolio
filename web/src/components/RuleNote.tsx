import { PROPOSED_RULE, PROPOSED_RULE_SOURCE, PROPOSED_RULE_URL } from '../config/legal';
import styles from './RuleNote.module.css';

export function RuleNote() {
  return (
    <section className={styles.note} aria-label="About the proposed rule">
      <h2>About the proposed 2031 rule</h2>
      {PROPOSED_RULE.map((p) => (
        <p key={p}>{p}</p>
      ))}
      <p>
        Source:{' '}
        <a href={PROPOSED_RULE_URL} target="_blank" rel="noreferrer">
          {PROPOSED_RULE_SOURCE}
        </a>
        . RiskLens reads energy certificates. It cannot tell from them whether a building is let.
      </p>
    </section>
  );
}
