import { Upload } from 'lucide-react';
import styles from './Intro.module.css';

const STEPS = [
  ['Upload a list', 'A CSV with postcodes or UPRNs. It stays in your browser.'],
  ['Confirm the matches', 'Pick the right certificate wherever there is doubt.'],
  ['Get the report', 'See what to look at first, then download a PDF.'],
] as const;

/** First-visit explanation. Shown with the sample only, so it never sits above a client's own results. */
export function Intro({ onUpload }: { onUpload: () => void }) {
  return (
    <section className={styles.intro} aria-labelledby="intro-title">
      <div className={styles.lead}>
        <h2 id="intro-title" className={styles.title}>
          Which of your buildings are exposed to the proposed 2031 EPC rule?
        </h2>
        <p className={styles.text}>
          The government intends larger rented commercial buildings to reach EPC B from 2031, where cost-effective. It is not law yet.
        </p>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={onUpload}>
            <Upload size={16} aria-hidden="true" /> Upload your buildings
          </button>
          <span className={styles.or}>or explore the sample below</span>
        </div>
      </div>
      <ol className={styles.steps}>
        {STEPS.map(([title, text], i) => (
          <li key={title}>
            <span className={styles.number} aria-hidden="true">
              {i + 1}
            </span>
            <span>
              <strong>{title}</strong>
              <span className={styles.stepText}>{text}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
