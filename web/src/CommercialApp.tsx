import { CalendarRange, Calculator, ListOrdered } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import styles from './App.module.css';
import { AboutPanel } from './components/AboutPanel';
import { BudgetPanel } from './components/BudgetPanel';
import { BuildingDialog } from './components/BuildingDialog';
import { ConfirmBanner } from './components/ConfirmBanner';
import { ExposureKpis } from './components/ExposureKpis';
import { ExposureTimeline } from './components/ExposureTimeline';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { Intro } from './components/Intro';
import { PanelHeader } from './components/PanelHeader';
import { PriorityList } from './components/PriorityList';
import { ReportDialog } from './components/ReportDialog';
import { RuleNote } from './components/RuleNote';
import { StatusGuide } from './components/StatusGuide';
import { UploadDialog } from './components/UploadDialog';
import { brand } from './config/brand';
import { buildExposureCsv } from './lib/commercialCsv';
import { needsConfirming } from './lib/commercialMatch';
import { downloadBlob, downloadText, exportFileName } from './lib/exportCsv';
import { assetLabel, priorityList, type ReviewedAsset, reviewPortfolio } from './lib/exposurePortfolio';
import type { ReportSettings } from './lib/reportSettings';
import type { PortfolioRow } from './lib/validateUpload';
import { useCommercialStore } from './state/commercialStore';

export default function CommercialApp({ onSwitchView, onContact }: { onSwitchView: () => void; onContact: () => void }) {
  const { error, rules: dataRules, assets, source, selectedId, rates, init, select, choose, showUpload, showSample, setRates } = useCommercialStore();
  const [uploadOpen, setUploadOpen] = useState(false);
  // 'all' is the full report. A building gets the one-page version.
  const [report, setReport] = useState<'all' | ReviewedAsset | null>(null);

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

  const illustrative = source.kind === 'sample';
  // Judge a client's certificates as of today, not the data date. The sample keeps the data date, to match its published PDF.
  const rules = useMemo(
    () => (dataRules && !illustrative ? { ...dataRules, as_of: new Date().toLocaleDateString('en-CA') } : dataRules),
    [dataRules, illustrative],
  );
  const reviewed = useMemo(() => (rules ? reviewPortfolio(assets, rules) : []), [assets, rules]);
  const toConfirm = useMemo(() => assets.filter(needsConfirming), [assets]);
  const selected = reviewed.find((r) => r.asset.asset_id === selectedId) ?? null;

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

  const buildReport = async (settings: ReportSettings): Promise<void> => {
    if (!rules || !dataRules || !report) return;
    const { buildOnePagePdf, buildReportPdf } = await import('./lib/reportPdf');
    const generated = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
    const ctx = { rules, settings, illustrative, generated, dataDate: dataRules.as_of };
    const doc = report === 'all' ? buildReportPdf({ ...ctx, reviewed, rates }) : buildOnePagePdf(ctx, report);
    downloadBlob(doc.output('blob'), exportFileName(report === 'all' ? '2031_report' : 'one_page', 'pdf'));
  };

  const openUpload = (): void => {
    setUploadOpen(true);
  };

  return (
    <div className={styles.shell}>
      <a className={styles.skip} href="#priority-list">
        Skip to priority list
      </a>
      <Header
        onSwitchView={onSwitchView}
        onContact={onContact}
        onUpload={openUpload}
        quietUpload={illustrative}
      />
      <main className={styles.main}>
        {error && (
          <p className={styles.error} role="alert">
            Could not load the data: {error}
          </p>
        )}
        {rules && dataRules && (
          <>
            {illustrative && <Intro onUpload={openUpload} />}
            <ConfirmBanner
              source={source}
              asOf={dataRules.as_of}
              toConfirm={toConfirm.length}
              onConfirm={nextToConfirm}
              onBackToSample={showSample}
              onExportCsv={() => {
                downloadText(buildExposureCsv(reviewed, rules, illustrative), exportFileName('exposure', 'csv'), 'text/csv');
              }}
              onReport={() => {
                setReport('all');
              }}
            />
            <ExposureKpis reviewed={reviewed} illustrative={illustrative} />
            <div className={`${styles.grid} ${styles.gridWide}`}>
              <section className={styles.panel} aria-label="Priority list" id="priority-list" tabIndex={-1}>
                <PanelHeader icon={ListOrdered} title="What to look at first" subtitle="By status, then lease end, then rent. Choose a building for its details" />
                <PriorityList items={priorityList(reviewed)} onSelect={select} />
                <StatusGuide />
              </section>
              <div className={styles.side}>
                <section className={styles.panel} aria-label="Timeline">
                  <PanelHeader
                    icon={CalendarRange}
                    title="When leases and certificates end"
                    subtitle={illustrative ? 'Lease ends are illustrative; EPC dates are real' : 'Lease ends and EPC expiry against the proposed rule'}
                  />
                  <ExposureTimeline reviewed={reviewed} rules={rules} onSelect={select} />
                </section>
                <section className={styles.panel} aria-label="Budget">
                  <PanelHeader icon={Calculator} title="Upgrade budget" subtitle="From your own rate" />
                  <BudgetPanel reviewed={reviewed} rates={rates} onChange={setRates} />
                </section>
              </div>
            </div>
            <AboutPanel />
            <RuleNote />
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
          onReport={() => {
            setReport(selected);
          }}
          onClose={() => {
            select(null);
          }}
        />
      )}
      {report && rules && (
        <ReportDialog
          building={report === 'all' ? null : assetLabel(report.asset)}
          clientPlaceholder={illustrative ? brand.sampleOwner : 'Your client'}
          toConfirm={toConfirm.length}
          onBuild={buildReport}
          onClose={() => {
            setReport(null);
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
