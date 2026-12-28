import { EXPOSURE_LABEL } from '../lib/labels';
import type { ExposureStatus } from '../types';
import styles from './StatusPill.module.css';

const TONE: Record<ExposureStatus, 'red' | 'amber' | 'grey' | 'green'> = {
  below_minimum: 'red',
  no_valid_epc: 'red',
  exposed_2031: 'amber',
  check_building_size: 'grey',
  unmatched: 'grey',
  below_threshold: 'green',
  meets_b: 'green',
  out_of_scope: 'grey',
};

/** Colour is always backed by the text label. */
export function StatusPill({ status }: { status: ExposureStatus }) {
  return <span className={`${styles.pill} ${styles[TONE[status]]}`}>{EXPOSURE_LABEL[status]}</span>;
}
