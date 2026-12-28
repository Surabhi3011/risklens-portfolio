import { brand } from '../config/brand';
import styles from './AboutPanel.module.css';

const SECTIONS: { title: string; points: string[] }[] = [
  {
    title: 'What you get',
    points: [
      'Which buildings are exposed to the proposed 2031 rule, and the annual rent that comes from them',
      'A list of what to look at first, with the reason for each building',
      'A PDF report with your logo and colour, and a CSV',
    ],
  },
  {
    title: 'How it works',
    points: [
      'Upload a CSV with a UPRN or postcode for each building. It stays in your browser',
      'Confirm the right certificate wherever there is any doubt',
      'Read the results on screen, then download the report',
    ],
  },
  {
    title: 'Who it is for',
    points: [
      'Surveyors and property consultancies that advise commercial landlords',
      'Landlords and funds with rented commercial buildings in England and Wales',
    ],
  },
  {
    title: 'Limitations',
    points: [
      'It screens EPC data. It is not an energy assessment, legal advice or a valuation',
      'The 2031 rule is proposed and may change. Exemptions and the 7-year payback test are not assessed',
      'Certificates of 1,000 m² or less are only included for four local authorities. Flood risk is not assessed',
    ],
  },
];

export const MAILTO = `mailto:${brand.contactEmail}?subject=${encodeURIComponent(`${brand.name}: sample for one of our buildings`)}&body=${encodeURIComponent(
  'Building name:\nPostcode:\nUPRN or EPC certificate number, if you have it:\n',
)}`;

export function AboutPanel() {
  return (
    <section className={styles.panel} aria-labelledby="about-title">
      <h2 id="about-title" className={styles.title}>
        About {brand.name}
      </h2>
      <div className={styles.grid}>
        {SECTIONS.map(({ title, points }) => (
          <div key={title}>
            <h3>{title}</h3>
            <ul>
              {points.map((p) => (
                <li key={p}>{p}.</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className={styles.contact}>
        <a className={styles.button} href={MAILTO}>
          Request a sample for one of your buildings
        </a>
        {/* A mailto link does nothing on a computer with no mail app, so show the address too. */}
        <span>Opens an email to {brand.contactEmail}</span>
      </div>
    </section>
  );
}
