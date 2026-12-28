import { Building2, CalendarClock, CircleHelp, PoundSterling, TriangleAlert } from 'lucide-react';
import { exposureKpis, type ReviewedAsset } from '../lib/exposurePortfolio';
import { formatGbpCompact, formatInt } from '../lib/format';
import { KpiCards } from './KpiRow';

export function ExposureKpis({ reviewed, illustrative }: { reviewed: readonly ReviewedAsset[]; illustrative: boolean }) {
  const k = exposureKpis(reviewed);
  return (
    <KpiCards
      cards={[
        {
          label: 'Exposed to 2031',
          value: `${formatInt(k.exposed)} of ${formatInt(k.buildings)}`,
          note: `Over 1,000 m² and rated C to E${k.belowMinimum > 0 ? `. ${formatInt(k.belowMinimum)} more below today’s minimum` : ''}`,
          icon: TriangleAlert,
          lead: true,
        },
        {
          label: 'Annual rent exposed',
          value: formatGbpCompact(k.rentExposed),
          note: [illustrative ? 'Illustrative rents' : 'From the rents you supplied', k.rentUnknown > 0 && `${formatInt(k.rentUnknown)} not supplied`]
            .filter(Boolean)
            .join('. '),
          icon: PoundSterling,
        },
        {
          label: 'EPCs expiring before 2031',
          value: formatInt(k.expiringBefore2031),
          note: k.expired > 0 ? `${formatInt(k.expired)} more already expired` : 'None already expired',
          icon: CalendarClock,
        },
        {
          label: 'Need confirmation',
          value: formatInt(k.unmatched + k.checkSize),
          note:
            [k.unmatched > 0 && `${formatInt(k.unmatched)} without a certificate`, k.checkSize > 0 && `${formatInt(k.checkSize)} building size to check`]
              .filter(Boolean)
              .join(', ') || 'Nothing to confirm',
          icon: CircleHelp,
        },
        { label: 'Buildings reviewed', value: formatInt(k.buildings), note: 'Commercial, in England and Wales', icon: Building2 },
      ]}
    />
  );
}
