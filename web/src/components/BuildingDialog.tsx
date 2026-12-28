import { ExternalLink } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { registerUrl } from '../lib/commercialMatch';
import { certificateExpiry } from '../lib/exposure';
import { assetLabel, type ReviewedAsset } from '../lib/exposurePortfolio';
import { formatDate, formatGbp, formatInt } from '../lib/format';
import { EXPOSURE_NOTE, PAYBACK_LABEL, PAYBACK_ORDER } from '../lib/labels';
import type { CommercialCertificate, Rules } from '../types';
import styles from './BuildingDialog.module.css';
import { StatusPill } from './StatusPill';

interface BuildingDialogProps {
  item: ReviewedAsset;
  rules: Rules;
  /** Sample portfolio: rents and leases are made up. */
  illustrative: boolean;
  /** Other buildings still to confirm. */
  othersToConfirm: number;
  onChoose: (choice: CommercialCertificate | 'none' | 'undo') => void;
  onNext: () => void;
  /** Opens the settings for a one-page report on this building. */
  onReport: () => void;
  onClose: () => void;
}

function RegisterLink({ certificate }: { certificate: CommercialCertificate }) {
  const url = registerUrl(certificate);
  if (!url) return <>Not held for this certificate</>;
  return (
    <a className={styles.link} href={url} target="_blank" rel="noreferrer">
      View on the EPC register <ExternalLink size={13} aria-hidden="true" />
      <span className={styles.hidden}> (opens in a new tab)</span>
    </a>
  );
}

export function BuildingDialog({ item, rules, illustrative, othersToConfirm, onChoose, onNext, onReport, onClose }: BuildingDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { asset, exposure } = item;
  const c = asset.certificate;
  const choosing = c === null && asset.candidates.length > 0 && !asset.none_match;

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  // Closing the native dialog first returns focus to the button that opened it, then onClose unmounts this.
  const close = (): void => ref.current?.close();

  // Moving to another building, or making a choice, replaces the content: start again from the top.
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bodyRef.current?.scrollTo(0, 0);
    bodyRef.current?.focus();
  }, [asset.asset_id, choosing]);

  const facts: [string, string][] = [
    ['Reference', asset.asset_id],
    ['Postcode', asset.postcode ?? c?.postcode ?? 'Not supplied'],
    ['Building area', asset.building_area_m2 === null ? 'Not supplied' : `${formatInt(asset.building_area_m2)} m²`],
    ['Annual rent', asset.annual_rent_gbp === null ? 'Not supplied' : formatGbp(asset.annual_rent_gbp)],
    ['Lease end', asset.lease_end === null ? 'Not supplied' : formatDate(asset.lease_end)],
  ];

  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby={titleId} onClose={onClose}>
      <header className={styles.head}>
        <div>
          <h2 id={titleId} className={styles.title}>
            {assetLabel(asset)}
          </h2>
          <StatusPill status={exposure.status} />
        </div>
        <button type="button" className={styles.close} onClick={close} aria-label="Close building details">
          ✕
        </button>
      </header>

      <div className={styles.body} ref={bodyRef} tabIndex={-1}>
        <p className={styles.note}>{EXPOSURE_NOTE[exposure.status]}</p>

        <dl className={styles.facts}>
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {item.sharedWith.length > 0 && (
          <p className={styles.note}>The same certificate is used for {item.sharedWith.join(', ')}. Check whether this is one building or two.</p>
        )}
        {illustrative && <p className={styles.muted}>Name, rent, lease and building area are illustrative.</p>}

        {choosing && (
          <section>
            <h3 className={styles.h3}>Which certificate is this building?</h3>
            <p className={styles.muted}>
              {asset.candidates.length === 1 ? 'One certificate' : `${String(asset.candidates.length)} certificates`} to
              choose from{asset.uprn && ', because the UPRN did not give a match at the postcode supplied'}. Open the
              register to check the address, then select the match. If several match, choose the newest.
            </p>
            <ul className={styles.candidates}>
              {asset.candidates.map((x, i) => {
                const expiry = certificateExpiry(x.lodgement_date, rules);
                return (
                  <li key={x.certificate_number ?? String(i)} className={styles.candidate}>
                    <span className={styles.band} aria-label={`Band ${x.band_current}`}>
                      {x.band_current}
                    </span>
                    <div className={styles.candidateText}>
                      <p>
                        <strong>{x.floor_area_m2 === null ? 'Area unknown' : `${formatInt(x.floor_area_m2)} m²`}</strong>
                        {x.property_type && ` · ${x.property_type}`}
                        {x.postcode && ` · ${x.postcode}`}
                      </p>
                      <p className={styles.muted}>
                        Certificate dated {formatDate(x.lodgement_date)}, {expiry < rules.as_of ? 'expired' : 'valid until'}{' '}
                        {formatDate(expiry)}
                      </p>
                      <RegisterLink certificate={x} />
                    </div>
                    <button
                      type="button"
                      className={styles.primary}
                      aria-label={`Select the certificate dated ${formatDate(x.lodgement_date)}, band ${x.band_current}`}
                      onClick={() => {
                        onChoose(x);
                      }}
                    >
                      Select
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => {
                onChoose('none');
              }}
            >
              None of these
            </button>
          </section>
        )}

        {c === null && !choosing && (
          <p className={styles.muted}>
            {asset.none_match
              ? 'You said none of the possible certificates is this building.'
              : 'No certificate over 1,000 m² was found for the UPRN or postcode. There may still be a smaller one on the register.'}
          </p>
        )}

        {c && (
          <section>
            <h3 className={styles.h3}>Certificate</h3>
            <dl className={styles.facts}>
              <div>
                <dt>Band</dt>
                <dd>
                  {c.band_current}
                  {c.score_current !== null && ` (score ${String(c.score_current)})`}
                </dd>
              </div>
              <div>
                <dt>Floor area</dt>
                <dd>{c.floor_area_m2 === null ? 'Unknown' : `${formatInt(c.floor_area_m2)} m²`}</dd>
              </div>
              <div>
                <dt>Dated</dt>
                <dd>{formatDate(c.lodgement_date)}</dd>
              </div>
              <div>
                <dt>{exposure.status === 'no_valid_epc' ? 'Expired' : 'Valid until'}</dt>
                <dd>{exposure.certificate_expiry ? formatDate(exposure.certificate_expiry) : 'Unknown'}</dd>
              </div>
              <div>
                <dt>Type</dt>
                <dd>{c.property_type ?? 'Unknown'}</dd>
              </div>
              <div>
                <dt>Register</dt>
                <dd>
                  <RegisterLink certificate={c} />
                </dd>
              </div>
            </dl>
            {c.recs && c.recs.length > 0 && (
              <>
                <h3 className={styles.h3}>Recommendations by payback</h3>
                <p className={styles.muted}>
                  Categories set by the energy assessor. They are evidence for a specialist, not a result of the 7-year
                  payback test.
                </p>
                {PAYBACK_ORDER.map((p) => {
                  const recs = c.recs?.filter((r) => r.payback_type === p) ?? [];
                  return (
                    recs.length > 0 && (
                      <div key={p}>
                        <h4 className={styles.h4}>
                          {PAYBACK_LABEL[p]} ({recs.length})
                        </h4>
                        <ul className={styles.recs}>
                          {recs.map((r) => (
                            <li key={r.item}>{r.text || 'No description given'}</li>
                          ))}
                        </ul>
                      </div>
                    )
                  );
                })}
              </>
            )}
          </section>
        )}
      </div>

      <footer className={styles.foot}>
        {!choosing && asset.candidates.length > 0 && (
          <button
            type="button"
            className={styles.secondary}
            onClick={() => {
              onChoose('undo');
            }}
          >
            Change certificate
          </button>
        )}
        {c && (
          <button type="button" className={styles.secondary} onClick={onReport}>
            One-page report
          </button>
        )}
        {othersToConfirm > 0 && (
          <button type="button" className={choosing ? styles.secondary : styles.primary} onClick={onNext}>
            {choosing ? 'Skip to next' : 'Next to confirm'} ({othersToConfirm} left)
          </button>
        )}
        <button type="button" className={styles.secondary} onClick={close}>
          Close
        </button>
      </footer>
    </dialog>
  );
}
