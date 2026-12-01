'use client';

import { useCallback, useEffect, useState } from 'react';
import { Download, Eye, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { fetchDashboard, type DashboardData } from '@/lib/api';
import { formatPrice } from '@/lib/helpers';
import { toast } from 'sonner';

type Granularity = 'month' | 'year';
type MetricKey = 'inventoryAdded' | 'sales' | 'revenue' | 'enquiries';

const GOLD = '#D7B56D';
const MUTED = '#B4B4B4';
const FAINT = '#949494';
const GRID = '#2B2B2B';

const chartDefinitions: Array<{
  key: MetricKey;
  title: string;
  kind: 'bar' | 'line';
  currency?: boolean;
}> = [
  { key: 'inventoryAdded', title: 'Inventory added', kind: 'bar' },
  { key: 'sales', title: 'Vehicles sold', kind: 'bar' },
  { key: 'revenue', title: 'Revenue', kind: 'line', currency: true },
  { key: 'enquiries', title: 'Customer enquiries', kind: 'line' },
];

export default function AdminDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [granularity, setGranularity] = useState<Granularity>('month');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async (filters?: {
    from?: string;
    to?: string;
    granularity?: Granularity;
  }) => {
    setLoading(true);
    setError(false);
    try {
      const result = await fetchDashboard(filters);
      setData(result);
      setFrom(result.range.from);
      setTo(result.range.to);
      setGranularity(result.range.granularity);
    } catch {
      setError(true);
      toast.error('Could not load dashboard analytics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['Period', 'Inventory added', 'Sales', 'Revenue (INR)', 'Enquiries'],
      ...data.series.map((row) => [row.period, row.inventoryAdded, row.sales, row.revenue, row.enquiries]),
    ];
    const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `saatvik-cars-analytics-${data.range.from}-to-${data.range.to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!data && loading) return <DashboardSkeleton />;

  if (!data) {
    return (
      <div className="p-6 text-center">
        <p className="text-sm text-[#B4B4B4]">
          {error ? 'Could not load dealership analytics.' : 'Dashboard data is unavailable.'}
        </p>
        <Button
          variant="outline"
          onClick={() => void load()}
          disabled={loading}
          className="mt-4 h-9 rounded-full border-[#444] px-4 text-sm text-white hover:bg-[#222]"
        >
          Retry
        </Button>
      </div>
    );
  }

  const { overview } = data;
  const metrics = [
    { label: 'Total vehicles', value: overview.totalVehicles.toLocaleString('en-IN') },
    { label: 'Available vehicles', value: overview.availableVehicles.toLocaleString('en-IN') },
    { label: 'Reserved vehicles', value: overview.reservedVehicles === null ? '—' : overview.reservedVehicles.toLocaleString('en-IN') },
    { label: 'Vehicles sold', value: overview.soldVehicles.toLocaleString('en-IN') },
    { label: 'Enquiries', value: overview.totalEnquiries.toLocaleString('en-IN') },
    { label: 'New enquiries', value: overview.newEnquiries.toLocaleString('en-IN') },
    { label: 'Active leads', value: overview.activeLeads.toLocaleString('en-IN') },
    { label: 'Interested leads', value: overview.interestedLeads.toLocaleString('en-IN') },
    { label: 'Follow-ups due', value: overview.followUpsDue.toLocaleString('en-IN') },
    { label: 'Lead conversion', value: `${overview.conversionRate}%` },
    { label: 'Sales in range', value: overview.sales.toLocaleString('en-IN') },
    { label: 'Revenue in range', value: formatPrice(overview.revenue) },
  ];

  return (
    <div className="space-y-4 bg-[#0E0D0C] p-4 text-white sm:p-5 lg:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-white sm:text-2xl">Dealership overview</h1>
          <p className="mt-1 text-sm text-[#B4B4B4]">
            Inventory, sales and customer enquiries across the selected dates.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <DateField
            label="From"
            ariaLabel="Analytics start date"
            value={from}
            max={to || undefined}
            onChange={setFrom}
          />
          <DateField
            label="To"
            ariaLabel="Analytics end date"
            value={to}
            min={from || undefined}
            onChange={setTo}
          />
          <label className="text-xs text-[#B4B4B4]">
            Group by
            <select
              aria-label="Analytics granularity"
              value={granularity}
              onChange={(event) => setGranularity(event.target.value as Granularity)}
              className="mt-1 block h-9 rounded-md border border-[#444] bg-[#111] px-2 text-sm text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <option value="month">Month</option>
              <option value="year">Year</option>
            </select>
          </label>
          <Button
            size="sm"
            onClick={() => void load({ from, to, granularity })}
            disabled={loading || !from || !to}
            className="h-9 rounded-full bg-white px-4 text-sm font-medium text-black hover:bg-[#E5E5E5]"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Apply'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={exportCsv}
            className="h-9 rounded-full border-[#444] px-4 text-sm text-white hover:bg-[#222]"
          >
            <Download aria-hidden="true" className="mr-1.5 h-4 w-4" />
            Export CSV
          </Button>
        </div>
      </div>

      <section aria-label="Dealership metrics" className="grid grid-cols-2 overflow-hidden rounded-lg bg-[#111] sm:grid-cols-3 lg:grid-cols-6">
        {metrics.map(({ label, value }) => (
          <div key={label} className="min-w-0 border-r border-t border-[#1A1A1A] px-3 py-3 first:border-t-0 sm:px-4 lg:border-t-0">
            <p className="text-xs text-[#B4B4B4]">{label}</p>
            <p className="mt-1 truncate text-lg font-medium tabular-nums text-white sm:text-xl">{value}</p>
          </div>
        ))}
      </section>

      <section aria-label="Trends" className="grid gap-3 lg:grid-cols-2">
        {chartDefinitions.map((chart) => (
          <ChartCard key={chart.key} title={chart.title}>
            <TimeSeriesChart
              data={data.series}
              metric={chart.key}
              title={chart.title}
              granularity={data.range.granularity}
              kind={chart.kind}
              currency={chart.currency}
            />
          </ChartCard>
        ))}
      </section>

      <section aria-label="Inventory and activity" className="grid gap-3 lg:grid-cols-2">
        <ChartCard title="Inventory listing status">
          <div className="space-y-4">
            <div
              className="flex h-2 overflow-hidden rounded-full bg-[#2A2A2A]"
              role="img"
              aria-label={`${overview.activeListings} active and ${overview.inactiveListings} inactive listings`}
            >
              {overview.totalVehicles > 0 && (
                <span
                  className="h-full bg-[#D7B56D]"
                  style={{ width: `${(overview.activeListings / overview.totalVehicles) * 100}%` }}
                />
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <MetricRow label="Active listings" value={overview.activeListings} />
              <MetricRow label="Inactive listings" value={overview.inactiveListings} />
              <MetricRow
                label="Reserved vehicles"
                value={overview.reservedVehicles === null ? '—' : overview.reservedVehicles}
              />
              <MetricRow
                label="Lead conversions"
                value={overview.convertedLeads === null ? '—' : overview.convertedLeads}
              />
            </div>
            <p className="text-xs leading-5 text-[#B4B4B4]">
              Counts use vehicle lifecycle status and leads marked converted.
            </p>
          </div>
        </ChartCard>

        <ChartCard title={`Popular brands · ${data.popularBrands.length}`}>
          <div className="space-y-3">
            {data.popularBrands.length === 0 ? (
              <EmptyState>No brand view data is available yet.</EmptyState>
            ) : (
              data.popularBrands.map((brand) => {
                const maxViews = Math.max(...data.popularBrands.map((item) => item.views), 1);
                return (
                  <div key={brand.brand} className="space-y-1">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="truncate text-white">{brand.brand}</span>
                      <span className="shrink-0 tabular-nums text-[#B4B4B4]">
                        {brand.views.toLocaleString('en-IN')} views
                      </span>
                    </div>
                    <div className="h-1 overflow-hidden rounded-full bg-[#2A2A2A]" aria-hidden="true">
                      <div className="h-full bg-[#D7B56D]" style={{ width: `${(brand.views / maxViews) * 100}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </ChartCard>

        <ChartCard title={`Most viewed vehicles · ${data.mostViewedVehicles.length}`}>
          <div className="space-y-2">
            {data.mostViewedVehicles.length === 0 ? (
              <EmptyState>No active vehicles have view records yet.</EmptyState>
            ) : (
              data.mostViewedVehicles.map((vehicle) => (
                <div key={vehicle.id} className="flex min-w-0 items-center gap-3 py-1">
                  <div
                    aria-hidden="true"
                    className="h-12 w-16 shrink-0 rounded-sm bg-[#222] bg-cover bg-center"
                    style={vehicle.images[0] ? { backgroundImage: `url(${JSON.stringify(vehicle.images[0])})` } : undefined}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-white">{vehicle.name}</p>
                    <p className="truncate text-xs text-[#B4B4B4]">
                      {vehicle.brand} · {formatPrice(vehicle.price)}
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1.5 text-sm tabular-nums text-[#B4B4B4]">
                    <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                    {vehicle.views.toLocaleString('en-IN')}
                  </span>
                </div>
              ))
            )}
          </div>
        </ChartCard>

        <ChartCard title={`Recent activity · ${data.activity.length}`}>
          <div className="space-y-2">
            {data.activity.length === 0 ? (
              <EmptyState>No inventory, enquiry or sale activity in this range.</EmptyState>
            ) : (
              data.activity.slice(0, 4).map((item) => (
                <div key={`${item.type}-${item.id}`} className="flex items-start justify-between gap-3 py-1">
                  <p className="min-w-0 text-sm leading-5 text-white">{item.title}</p>
                  <time className="shrink-0 text-xs text-[#B4B4B4]" dateTime={item.occurredAt}>
                    {formatActivityDate(item.occurredAt)}
                  </time>
                </div>
              ))
            )}
          </div>
        </ChartCard>
      </section>
    </div>
  );
}

function DateField({
  label,
  ariaLabel,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  ariaLabel: string;
  value: string;
  min?: string;
  max?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="text-xs text-[#B4B4B4]">
      {label}
      <input
        aria-label={ariaLabel}
        type="date"
        value={value}
        min={min}
        max={max}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 block h-9 rounded-md border border-[#444] bg-[#111] px-2 text-sm text-white [color-scheme:dark] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      />
    </label>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-lg bg-[#111] p-4">
      <h2 className="mb-2 text-sm font-medium text-white">{title}</h2>
      {children}
    </section>
  );
}

function TimeSeriesChart({
  data,
  metric,
  title,
  granularity,
  kind,
  currency = false,
}: {
  data: DashboardData['series'];
  metric: MetricKey;
  title: string;
  granularity: Granularity;
  kind: 'bar' | 'line';
  currency?: boolean;
}) {
  const width = 640;
  const height = 190;
  const left = 58;
  const right = 12;
  const top = 10;
  const bottom = 32;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const values = data.map((item) => item[metric]);
  const max = Math.max(0, ...values);
  const ticks = chartTicks(max);
  const ceiling = ticks[ticks.length - 1] || 1;
  const pointX = (index: number) => kind === 'bar'
    ? left + ((index + 0.5) * plotWidth) / Math.max(data.length, 1)
    : left + (data.length <= 1 ? plotWidth / 2 : (index * plotWidth) / (data.length - 1));
  const pointY = (value: number) => top + plotHeight - (value / ceiling) * plotHeight;
  const labelStep = Math.max(1, Math.ceil(data.length / 5));
  const formatValue = (value: number) => currency
    ? formatPrice(value)
    : value.toLocaleString('en-IN');

  return (
    <svg
      role="img"
      aria-label={`${title} by ${granularity}`}
      viewBox={`0 0 ${width} ${height}`}
      className="block h-40 w-full overflow-visible"
      preserveAspectRatio="none"
    >
      <title>{title} by {granularity}</title>
      {ticks.map((tick) => {
        const y = pointY(tick);
        return (
          <g key={tick}>
            <line x1={left} x2={width - right} y1={y} y2={y} stroke={GRID} strokeWidth="1" />
            <text x={left - 8} y={y + 4} textAnchor="end" fill={MUTED} fontSize="12">
              {currency ? formatPrice(tick) : tick.toLocaleString('en-IN')}
            </text>
          </g>
        );
      })}
      <line x1={left} x2={width - right} y1={top + plotHeight} y2={top + plotHeight} stroke="#555" strokeWidth="1" />
      {kind === 'bar' ? (
        values.map((value, index) => {
          const band = plotWidth / Math.max(data.length, 1);
          const barWidth = Math.min(24, band * 0.6);
          const y = pointY(value);
          return (
            <rect
              key={data[index].period}
              x={pointX(index) - barWidth / 2}
              y={y}
              width={barWidth}
              height={Math.max(0, top + plotHeight - y)}
              fill={GOLD}
            >
              <title>{data[index].period}: {formatValue(value)}</title>
            </rect>
          );
        })
      ) : (
        <>
          {values.length > 1 && (
            <polyline
              points={values.map((value, index) => `${pointX(index)},${pointY(value)}`).join(' ')}
              fill="none"
              stroke={GOLD}
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            >
              <title>{title}</title>
            </polyline>
          )}
          {values.length === 1 && <circle cx={pointX(0)} cy={pointY(values[0])} r="3" fill={GOLD} />}
        </>
      )}
      {data.map((item, index) => index % labelStep === 0 && (
        <text
          key={item.period}
          x={pointX(index)}
          y={height - 7}
          textAnchor="middle"
          fill={FAINT}
          fontSize="12"
        >
          {formatPeriod(item.period, granularity, data.length > 12)}
        </text>
      ))}
    </svg>
  );
}

function chartTicks(max: number): number[] {
  if (max === 0) return [0];
  const rawStep = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const multiple = [1, 2, 5, 10].find((candidate) => candidate * magnitude >= rawStep) ?? 10;
  const step = Math.max(1, multiple * magnitude);
  const ceiling = (Math.floor(max / step) + 1) * step;
  return Array.from({ length: Math.floor(ceiling / step) + 1 }, (_, index) => index * step);
}

function formatPeriod(period: string, granularity: Granularity, includeYear: boolean): string {
  if (granularity === 'year') return period;
  const [year, month] = period.split('-').map(Number);
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    ...(includeYear ? { year: '2-digit' as const } : {}),
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function MetricRow({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-[#B4B4B4]">{label}</span>
      <span className={`tabular-nums ${value === '—' ? 'text-[#949494]' : 'text-white'}`}>
        {typeof value === 'number' ? value.toLocaleString('en-IN') : value}
      </span>
    </div>
  );
}

function EmptyState({ children }: { children: React.ReactNode }) {
  return <p className="py-2 text-sm text-[#B4B4B4]">{children}</p>;
}

function formatActivityDate(value: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}

function DashboardSkeleton() {
  return (
    <div className="space-y-4 bg-[#0E0D0C] p-4 text-white sm:p-5 lg:p-6" aria-busy="true" aria-label="Loading dealership analytics">
      <div className="space-y-2">
        <div className="h-7 w-56 rounded bg-[#222]" />
        <div className="h-4 w-80 max-w-full rounded bg-[#222]" />
      </div>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-[#1A1A1A] sm:grid-cols-3 lg:grid-cols-6">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="space-y-2 bg-[#111] px-3 py-3 sm:px-4">
            <div className="h-4 w-20 rounded bg-[#222]" />
            <div className="h-6 w-24 rounded bg-[#222]" />
          </div>
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {chartDefinitions.map((chart) => (
          <div key={chart.key} className="h-56 rounded-lg bg-[#111] p-4">
            <div className="h-4 w-32 rounded bg-[#222]" />
            <div className="mt-6 h-36 rounded bg-[#181716]" />
          </div>
        ))}
      </div>
    </div>
  );
}
