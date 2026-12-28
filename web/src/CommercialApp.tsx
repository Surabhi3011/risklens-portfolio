import { ListOrdered } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import styles from './App.module.css';
import { BuildingDialog } from './components/BuildingDialog';
import { ConfirmBanner } from './components/ConfirmBanner';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { PanelHeader } from './components/PanelHeader';
import { PriorityList } from './components/PriorityList';
import { UploadDialog } from './components/UploadDialog';
import { buildExposureCsv } from './lib/commercialCsv';
import { needsConfirming } from './lib/commercialMatch';
import { downloadText, exportFileName } from './lib/exportCsv';
import { reviewPortfolio } from './lib/exposurePortfolio';
import type { PortfolioRow } from './lib/validateUpload';
import { useCommercialStore } from './state/commercialStore';

export default function CommercialApp({ onSwitchView }: { onSwitchView: () => void }) {
  const { error, rules, assets, source, selectedId, init, select, choose, showUpload } = useCommercialStore();
  const [uploadOpen, setUploadOpen] = useState(false);

  useEffect(() => {
    void init();
  }, [init]);

  // Start downloading DuckDB-Wasm as soon as the upload dialog opens, so matching is ready sooner.
  useEffect(() => {
    if (!uploadOpen) return;
    import('./lib/duck')
      .then((m) => m.warmUp())
      .catch(() => {
        /* surfaced on submit */
      });
  }, [uploadOpen]);

  const reviewed = useMemo(() => (rules ? reviewPortfolio(assets, rules) : []), [assets, rules]);
  const toConfirm = useMemo(() => assets.filter(needsConfirming), [assets]);
  const selected = reviewed.find((r) => r.asset.asset_id === selectedId) ?? null;
  const illustrative = source.kind === 'sample';

  // The next building to confirm after the open one, in file order, wrapping round.
  const nextToConfirm = (): void => {
    const from = assets.findIndex((a) => a.asset_id === selectedId);
    const next = [...assets.slice(from + 1), ...assets.slice(0, Math.max(from, 0))].find(needsConfirming);
    select(next?.asset_id ?? null);
  };

  const match = async (rows: PortfolioRow[], fileName: string): Promise<void> => {
    const commercial = rows.filter((r) => r.use === 'commercial');
    if (commercial.length === 0) {
      throw new Error('every row in this file is residential. Open the Residential demo to use it.');
    }
    const { matchCommercial } = await import('./lib/duck');
    showUpload(await matchCommercial(commercial), fileName, rows.length - commercial.length);
    setUploadOpen(false);
  };

  return (
    <div className={styles.shell}>
      <a className={styles.skip} href="#priority-list">
        Skip to priority list
      </a>
      <Header
        onSwitchView={onSwitchView}
        asOf={rules?.as_of ?? null}
        uploaded={source.kind === 'upload'}
        onExportCsv={() => {
          if (rules) downloadText(buildExposureCsv(reviewed, rules, illustrative), exportFileName('exposure', 'csv'), 'text/csv');
        }}
        onUpload={() => {
          setUploadOpen(true);
        }}
      />
      <main className={styles.main}>
        {error && (
          <p className={styles.error} role="alert">
            Could not load the data: {error}
          </p>
        )}
        {rules && (
          <>
            <ConfirmBanner source={source} total={assets.length} toConfirm={toConfirm.length} onConfirm={nextToConfirm} />
            <section className={styles.panel} aria-label="Priority list" id="priority-list" tabIndex={-1}>
              <PanelHeader icon={ListOrdered} title="Buildings" subtitle="By status, then lease end, then rent" />
              <PriorityList items={reviewed} onSelect={select} />
            </section>
          </>
        )}
      </main>
      {selected && rules && (
        <BuildingDialog
          item={selected}
          rules={rules}
          illustrative={illustrative}
          othersToConfirm={toConfirm.filter((a) => a.asset_id !== selectedId).length}
          onChoose={(choice) => {
            choose(selected.asset.asset_id, choice);
          }}
          onNext={nextToConfirm}
          onClose={() => {
            select(null);
          }}
        />
      )}
      <UploadDialog
        open={uploadOpen}
        onClose={() => {
          setUploadOpen(false);
        }}
        onSubmit={match}
      />
      <Footer />
    </div>
  );
}
