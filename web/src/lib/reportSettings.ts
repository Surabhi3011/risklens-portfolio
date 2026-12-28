// Report branding, kept only in this browser (PLAN-V2.md B4).
import { brand } from '../config/brand';

export interface ReportSettings {
  /** Never saved, so one client's name cannot appear on the next client's report. */
  clientName: string;
  preparedBy: string;
  /** PNG or JPEG data URL. */
  logo: string | null;
  accent: string; // #rrggbb
}

const KEY = 'risklens.report';
export const DEFAULT_SETTINGS: ReportSettings = { clientName: '', preparedBy: '', logo: null, accent: brand.accent };

export const isAccent = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
export const isLogo = (v: unknown): v is string => typeof v === 'string' && /^data:image\/(png|jpeg);base64,/.test(v);

export function parseSettings(raw: string | null): ReportSettings {
  try {
    const s = JSON.parse(raw ?? '{}') as Partial<Record<keyof ReportSettings, unknown>>;
    return {
      clientName: '',
      preparedBy: typeof s.preparedBy === 'string' ? s.preparedBy : '',
      logo: isLogo(s.logo) ? s.logo : null,
      accent: isAccent(s.accent) ? s.accent : brand.accent,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function loadSettings(): ReportSettings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return DEFAULT_SETTINGS; // storage blocked
  }
}

/** False when the browser refuses (storage blocked or full). The report can still be built. */
export function saveSettings(s: ReportSettings): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...s, clientName: undefined }));
    return true;
  } catch {
    return false;
  }
}
