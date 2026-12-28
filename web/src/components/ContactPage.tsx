import app from '../App.module.css';
import { brand } from '../config/brand';
import { MAILTO } from './AboutPanel';
import styles from './AboutPanel.module.css';
import { Footer } from './Footer';
import { Header } from './Header';

export function ContactPage({ onBack }: { onBack: () => void }) {
  return (
    <div className={app.shell}>
      <Header />
      <main className={app.main}>
        <section className={`${styles.panel} ${styles.contactPage}`} aria-labelledby="contact-title">
          <h2 id="contact-title" className={styles.title}>
            Contact
          </h2>
          <p>
            Ask for a sample report on one of your commercial buildings, or for a version of the report with your firm’s
            branding.
          </p>
          <h3>What to include</h3>
          <ul>
            <li>The building’s name and postcode.</li>
            <li>Its UPRN or EPC certificate number, if you have it.</li>
          </ul>
          <p>
            Email <a href={`mailto:${brand.contactEmail}`}>{brand.contactEmail}</a>
          </p>
          <div className={styles.contact}>
            <a className={styles.button} href={MAILTO}>
              Request a sample for one of your buildings
            </a>
            <button type="button" className={styles.back} onClick={onBack}>
              Back to the dashboard
            </button>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
