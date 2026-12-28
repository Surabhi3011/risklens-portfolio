import { create } from 'zustand';
import { loadRules } from '../lib/loadData';
import type { CommercialAsset, CommercialCertificate, Rules } from '../types';

export type CommercialSource = { kind: 'sample' } | { kind: 'upload'; fileName: string; skippedResidential: number };

interface CommercialState {
  error: string | null;
  rules: Rules | null;
  assets: CommercialAsset[];
  source: CommercialSource;
  selectedId: string | null;
  init: () => Promise<void>;
  select: (assetId: string | null) => void;
  /** Record the user's choice: a certificate, 'none' of the candidates, or 'undo' to choose again. */
  choose: (assetId: string, choice: CommercialCertificate | 'none' | 'undo') => void;
  showUpload: (assets: CommercialAsset[], fileName: string, skippedResidential: number) => void;
}

export const useCommercialStore = create<CommercialState>()((set, get) => ({
  error: null,
  rules: null,
  assets: [],
  source: { kind: 'sample' },
  selectedId: null,
  init: async () => {
    if (get().rules) return;
    try {
      set({ rules: await loadRules() });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },
  select: (selectedId) => {
    set({ selectedId });
  },
  choose: (assetId, choice) => {
    set((s) => ({
      assets: s.assets.map((a) =>
        a.asset_id === assetId
          ? { ...a, certificate: typeof choice === 'string' ? null : choice, none_match: choice === 'none' }
          : a,
      ),
    }));
  },
  showUpload: (assets, fileName, skippedResidential) => {
    set({ assets, source: { kind: 'upload', fileName, skippedResidential }, selectedId: null });
  },
}));
