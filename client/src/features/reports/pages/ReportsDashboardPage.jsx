/* Pagination is intentionally reset when report filters change. */
/* eslint-disable react-hooks/set-state-in-effect */
import {
  BarChart3,
  Boxes,
  CircleDollarSign,
  Download,
  FileSpreadsheet,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../../i18n';
import {
  useGetInventoryReportQuery,
  useGetReportsOverviewQuery,
  useGetRevenueReportQuery,
  useGetSentimentReportQuery,
} from '../reportsApi';
import {
  ChartCard,
  DonutChart,
  EmptyChart,
  GroupedBars,
  Legend,
  LineChart,
  palette,
} from '../components/ReportCharts';
import { exportExcel, exportPdf } from '../reportExports.jsx';

const periods = [
  ['DAILY', 'reports.daily'],
  ['WEEKLY', 'reports.weekly'],
  ['MONTHLY', 'reports.monthly'],
  ['YEARLY', 'reports.yearly'],
];
const statuses = [
  ['', 'reports.allStatuses'],
  ['QUEUED', 'reports.queued'],
  ['PROCESSING', 'reports.processing'],
  ['COMPLETED', 'reports.completed'],
  ['FAILED', 'reports.failed'],
];
const money = (value) =>
  `${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} ETB`;
const number = (value) =>
  Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
const percentage = (value) => `${Number(value || 0).toFixed(1)}%`;
const reportPeriodLabel = (period, t) =>
  t(`reports.${String(period || 'DAILY').toLowerCase()}`);
const enumLabel = (value, t) => {
  const key = String(value || '').toLowerCase();
  const translated = t(`reports.${key}`);
  return translated === `reports.${key}`
    ? String(value || t('reports.notAvailable'))
    : translated;
};

function Metric({ icon: Icon, label, value, detail }) {
  return (
    <article className="rounded-card border border-border bg-white p-5 shadow-card">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
        <Icon size={20} />
      </div>
      <p className="mt-4 text-sm font-semibold text-text-secondary">{label}</p>
      <p className="mt-1 font-heading text-2xl font-bold text-brand">{value}</p>
      {detail && <p className="mt-1 text-xs text-text-muted">{detail}</p>}
    </article>
  );
}
function State({ loading, error, onRetry, t }) {
  if (loading)
    return (
      <section
        className="rounded-card border border-border bg-white p-8 text-center text-sm text-text-muted"
        role="status"
      >
        {t('reports.loading')}
      </section>
    );
  if (error)
    return (
      <section
        className="rounded-card border border-danger/25 bg-danger-soft p-6 text-sm text-danger-dark"
        role="alert"
      >
        {error?.status === 403 ? t('reports.accessDenied') : t('reports.error')}{' '}
        <button
          type="button"
          onClick={onRetry}
          className="ml-2 font-semibold underline"
        >
          {t('reports.retry')}
        </button>
      </section>
    );
  return null;
}
function RefreshButton({ fetching, onClick, t }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={fetching}
      className="inline-flex items-center gap-2 rounded-control border border-border bg-white px-3 py-2 text-sm font-semibold text-brand disabled:opacity-50"
    >
      <RefreshCw size={15} className={fetching ? 'animate-spin' : ''} />
      {fetching ? t('reports.refreshing') : t('reports.refresh')}
    </button>
  );
}
function ExportButtons({ report, kind, title, period, t }) {
  const [busy, setBusy] = useState('');
  const run = async (type) => {
    setBusy(type);
    try {
      const action = type === 'pdf' ? exportPdf : exportExcel;
      await action({
        report,
        kind,
        title,
        period: reportPeriodLabel(period, t),
      });
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => run('pdf')}
        disabled={Boolean(busy)}
        className="inline-flex items-center gap-2 rounded-control border border-border px-3 py-2 text-sm font-semibold disabled:opacity-50"
      >
        <Download size={15} />
        {busy === 'pdf' ? t('reports.exporting') : t('reports.pdf')}
      </button>
      <button
        type="button"
        onClick={() => run('xlsx')}
        disabled={Boolean(busy)}
        className="inline-flex items-center gap-2 rounded-control border border-border px-3 py-2 text-sm font-semibold disabled:opacity-50"
      >
        <FileSpreadsheet size={15} />
        {busy === 'xlsx' ? t('reports.exporting') : t('reports.excel')}
      </button>
    </div>
  );
}

function RevenueSection({ report, period, t, refresh }) {
  const timeline = report.current.timeline || [];
  const methods = report.current.byMethod || [];
  const average = timeline.length
    ? report.current.collected.amount / timeline.length
    : 0;
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-bold text-brand">
            {t('reports.revenueTitle')}
          </h2>
          <p className="text-sm text-text-secondary">
            {t('reports.revenueSubtitle')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <RefreshButton
            fetching={refresh.isFetching}
            onClick={refresh.refetch}
            t={t}
          />
          <ExportButtons
            report={report}
            kind="revenue"
            title={t('reports.revenueTitle')}
            period={period}
            t={t}
          />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          icon={CircleDollarSign}
          label={t('reports.collected')}
          value={money(report.current.collected.amount)}
          detail={`${report.current.collected.count} ${t('reports.transactions')}`}
        />
        <Metric
          icon={TrendingUp}
          label={t('reports.averageDailyRevenue')}
          value={money(average)}
        />
        <Metric
          icon={TrendingDown}
          label={t('reports.refunded')}
          value={money(report.current.refunded.amount)}
        />
        <Metric
          icon={CircleDollarSign}
          label={t('reports.outstanding')}
          value={money(report.outstanding.amount)}
        />
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <ChartCard
          title={t('reports.revenueTrend')}
          subtitle={t('reports.actualPeriodData')}
        >
          <Legend
            items={[{ label: t('reports.currentPeriod'), color: palette.gold }]}
          />
          {timeline.length ? (
            <LineChart
              rows={timeline}
              series={[
                {
                  key: 'amount',
                  label: t('reports.currentPeriod'),
                  color: palette.gold,
                },
              ]}
              formatLabel={money}
              xLabel={t('reports.date')}
              yLabel={t('reports.amount')}
              ariaLabel={t('reports.revenueTrendAria')}
            />
          ) : (
            <EmptyChart message={t('reports.noRevenueData')} />
          )}
        </ChartCard>
        <ChartCard
          title={t('reports.paymentBreakdown')}
          subtitle={t('reports.actualPeriodData')}
        >
          <Legend
            items={[{ label: t('reports.revenue'), color: palette.gold }]}
          />
          {methods.length ? (
            <DonutChart
              items={methods.map((row) => ({
                label: enumLabel(row.method, t),
                value: row.amount,
                color: palette.gold,
              }))}
              centerValue={money(report.current.collected.amount)}
              centerLabel={t('reports.collected')}
              ariaLabel={t('reports.paymentBreakdownAria')}
            />
          ) : (
            <EmptyChart message={t('reports.noRevenueData')} />
          )}
        </ChartCard>
      </div>
      <ChartCard title={t('reports.paymentMethods')}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-wide text-text-muted">
              <tr>
                <th className="px-3 py-3">{t('reports.method')}</th>
                <th className="px-3 py-3">{t('reports.amount')}</th>
                <th className="px-3 py-3">{t('reports.transactions')}</th>
              </tr>
            </thead>
            <tbody>
              {methods.map((row) => (
                <tr
                  key={row.method}
                  className="border-b border-border last:border-0"
                >
                  <td className="px-3 py-3 font-semibold">
                    {enumLabel(row.method, t)}
                  </td>
                  <td className="px-3 py-3">{money(row.amount)}</td>
                  <td className="px-3 py-3">{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!methods.length && (
            <EmptyChart message={t('reports.noRevenueData')} />
          )}
        </div>
      </ChartCard>
    </section>
  );
}

function InventorySection({ report, period, t, refresh }) {
  const inventory = report.current;
  const statusItems = inventory.status || [];
  const movementRows = inventory.movementTypes || [];
  const alertItems = inventory.lowItems || [];
  const outOfStockItems = alertItems.filter(
    (item) => item.alertClassification === 'OUT_OF_STOCK',
  );
  const lowStockItems = alertItems.filter(
    (item) => item.alertClassification === 'LOW_STOCK',
  );
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-bold text-brand">
            {t('reports.inventoryTitle')}
          </h2>
          <p className="text-sm text-text-secondary">
            {t('reports.inventorySubtitle')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <RefreshButton
            fetching={refresh.isFetching}
            onClick={refresh.refetch}
            t={t}
          />
          <ExportButtons
            report={report}
            kind="inventory"
            title={t('reports.inventoryTitle')}
            period={period}
            t={t}
          />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          icon={Boxes}
          label={t('reports.stockGroups')}
          value={inventory.levels.length}
        />
        <Metric
          icon={TrendingDown}
          label={t('reports.lowStock')}
          value={lowStockItems.length}
        />
        <Metric
          icon={BarChart3}
          label={t('reports.consumed')}
          value={number(
            inventory.consumption.reduce(
              (sum, row) => sum + Number(row.quantity || 0),
              0,
            ),
          )}
          detail={t('reports.separateUnits')}
        />
        <Metric
          icon={Boxes}
          label={t('reports.movementCount')}
          value={number(
            movementRows.reduce(
              (sum, row) => sum + Number(row.movements || 0),
              0,
            ),
          )}
        />
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <ChartCard
          title={t('reports.inventoryTrend')}
          subtitle={t('reports.actualPeriodData')}
        >
          <Legend
            items={[{ label: t('reports.consumed'), color: palette.gold }]}
          />
          {inventory.trend?.length ? (
            <LineChart
              rows={inventory.trend}
              series={[
                {
                  key: 'quantity',
                  label: t('reports.consumed'),
                  color: palette.gold,
                },
              ]}
              formatLabel={number}
              ariaLabel={t('reports.inventoryTrendAria')}
            />
          ) : (
            <EmptyChart message={t('reports.noInventoryData')} />
          )}
        </ChartCard>
        <ChartCard
          title={t('reports.inventoryStatus')}
          subtitle={t('reports.actualPeriodData')}
        >
          {statusItems.length ? (
            <DonutChart
              items={statusItems.map((row) => ({
                label: enumLabel(row.status, t),
                value: row.count,
                color:
                  row.status === 'HEALTHY'
                    ? palette.positive
                    : row.status === 'LOW_STOCK'
                      ? palette.gold
                      : palette.negative,
              }))}
              centerValue={statusItems.reduce((sum, row) => sum + row.count, 0)}
              centerLabel={t('reports.items')}
              ariaLabel={t('reports.inventoryStatusAria')}
            />
          ) : (
            <EmptyChart message={t('reports.noInventoryData')} />
          )}
        </ChartCard>
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <ChartCard title={t('reports.consumptionByCategory')}>
          <GroupedBars
            rows={inventory.consumption.slice(0, 10)}
            series={[
              {
                key: 'quantity',
                label: t('reports.consumed'),
                color: palette.gold,
              },
            ]}
            formatValue={number}
            ariaLabel={t('reports.consumptionAria')}
          />
        </ChartCard>
        <ChartCard title={t('reports.stockMovements')}>
          <GroupedBars
            rows={movementRows}
            series={[
              {
                key: 'movements',
                label: t('reports.movementCount'),
                color: palette.brand,
              },
            ]}
            formatValue={number}
            ariaLabel={t('reports.stockMovementsAria')}
          />
        </ChartCard>
      </div>
      <ChartCard title={t('reports.alerts')}>
        <div className="mb-4 flex flex-wrap gap-2 text-xs font-bold">
          <span className="rounded-full bg-danger-soft px-3 py-1 text-danger-dark">
            Out of stock: {outOfStockItems.length}
          </span>
          <span className="rounded-full bg-warning-soft px-3 py-1 text-warning-dark">
            {t('reports.lowStock')}: {lowStockItems.length}
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {alertItems.length ? (
            alertItems.map((item) => (
              <div
                key={item._id || item.sku}
                className={`rounded-control border p-3 text-sm ${item.alertClassification === 'OUT_OF_STOCK' ? 'border-danger/25 bg-danger-soft' : 'border-warning/25 bg-warning-soft'}`}
              >
                <p className="font-semibold text-warning-dark">
                  {item.name} Â· {item.unit}
                </p>
                <p className="mt-1 text-text-secondary">
                  On hand: {number(item.quantityOnHand)} {item.unit} · Reorder:{' '}
                  {item.reorderLevel == null
                    ? 'Not configured'
                    : `${number(item.reorderLevel)} ${item.unit}`}
                </p>
                <p className="mt-1 text-xs font-semibold text-text-secondary">
                  {item.alertClassification === 'OUT_OF_STOCK'
                    ? 'Out of stock'
                    : t('reports.lowStock')}{' '}
                  · {item.sku}
                </p>
              </div>
            ))
          ) : (
            <p className="text-sm text-text-muted">{t('reports.noAlerts')}</p>
          )}
        </div>
      </ChartCard>
    </section>
  );
}

function SentimentSection({
  report,
  period,
  filters,
  setFilters,
  page,
  setPage,
  t,
  refresh,
}) {
  const [sort, setSort] = useState({ key: 'reviewDate', direction: 'desc' });
  const sortedRecords = useMemo(
    () =>
      [...(report.records || [])].sort((a, b) => {
        const left = a[sort.key] || '';
        const right = b[sort.key] || '';
        return (
          String(left).localeCompare(String(right)) *
          (sort.direction === 'asc' ? 1 : -1)
        );
      }),
    [report.records, sort],
  );
  const changeSort = (key) =>
    setSort((current) => ({
      key,
      direction:
        current.key === key && current.direction === 'desc' ? 'asc' : 'desc',
    }));
  const overview = report.overview;
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-bold text-brand">
            {t('reports.sentimentTitle')}
          </h2>
          <p className="text-sm text-text-secondary">
            {t('reports.sentimentSubtitle')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <RefreshButton
            fetching={refresh.isFetching}
            onClick={refresh.refetch}
            t={t}
          />
          <ExportButtons
            report={{ ...report, records: sortedRecords }}
            kind="sentiment"
            title={t('reports.sentimentTitle')}
            period={period}
            t={t}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3 rounded-card border border-border bg-white p-4 shadow-card">
        <label className="text-sm font-semibold">
          <span className="mb-1 block text-text-secondary">
            {t('reports.source')}
          </span>
          <select
            value={filters.sourceType}
            onChange={(event) => {
              setFilters({ ...filters, sourceType: event.target.value });
              setPage(1);
            }}
            className="rounded-control border border-border bg-white px-3 py-2"
          >
            <option value="">{t('reports.allSources')}</option>
            <option value="HOTEL">{t('reports.hotel')}</option>
            <option value="RESTAURANT">{t('reports.restaurant')}</option>
          </select>
        </label>
        <label className="text-sm font-semibold">
          <span className="mb-1 block text-text-secondary">
            {t('reports.status')}
          </span>
          <select
            value={filters.status}
            onChange={(event) => {
              setFilters({ ...filters, status: event.target.value });
              setPage(1);
            }}
            className="rounded-control border border-border bg-white px-3 py-2"
          >
            {statuses.map(([value, key]) => (
              <option key={value} value={value}>
                {t(key)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => {
            setFilters({ sourceType: '', status: '' });
            setPage(1);
          }}
          className="rounded-control border border-border px-4 py-2 text-sm font-semibold"
        >
          {t('reports.resetFilters')}
        </button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Metric
          icon={BarChart3}
          label={t('reports.totalCompleted')}
          value={overview.completed}
        />
        <Metric
          icon={TrendingUp}
          label={t('reports.positivePercentage')}
          value={percentage(overview.positivePercentage)}
          detail={`${overview.positive} ${t('reports.records')}`}
        />
        <Metric
          icon={TrendingDown}
          label={t('reports.negativePercentage')}
          value={percentage(overview.negativePercentage)}
          detail={`${overview.negative} ${t('reports.records')}`}
        />
        <Metric
          icon={RefreshCw}
          label={t('reports.processingStatus')}
          value={overview.processing}
          detail={`${t('reports.queued')}: ${overview.queued}`}
        />
        <Metric
          icon={CircleDollarSign}
          label={t('reports.failed')}
          value={overview.failed}
        />
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <ChartCard
          title={t('reports.sentimentDistribution')}
          subtitle={t('reports.completedDenominator')}
        >
          <DonutChart
            items={[
              {
                label: t('reports.positive'),
                value: overview.positive,
                color: palette.positive,
              },
              {
                label: t('reports.negative'),
                value: overview.negative,
                color: palette.negative,
              },
            ]}
            centerValue={overview.completed}
            centerLabel={t('reports.completed')}
            ariaLabel={t('reports.distributionAria', {
              positive: percentage(overview.positivePercentage),
              negative: percentage(overview.negativePercentage),
            })}
          />
        </ChartCard>
        <ChartCard
          title={t('reports.sourceComparison')}
          subtitle={t('reports.completedDenominator')}
        >
          <GroupedBars
            rows={report.sourceBreakdown}
            series={[
              {
                key: 'positive',
                label: t('reports.positive'),
                color: palette.positive,
              },
              {
                key: 'negative',
                label: t('reports.negative'),
                color: palette.negative,
              },
            ]}
            formatValue={number}
            ariaLabel={t('reports.sourceComparisonAria')}
          />
          <Legend
            items={[
              { label: t('reports.positive'), color: palette.positive },
              { label: t('reports.negative'), color: palette.negative },
            ]}
          />
        </ChartCard>
      </div>
      <ChartCard
        title={t('reports.sentimentTrend')}
        subtitle={t('reports.actualPeriodData')}
      >
        <Legend
          items={[
            { label: t('reports.positive'), color: palette.positive },
            { label: t('reports.negative'), color: palette.negative },
          ]}
        />
        {report.trend.length ? (
          <LineChart
            rows={report.trend}
            series={[
              {
                key: 'positive',
                label: t('reports.positive'),
                color: palette.positive,
              },
              {
                key: 'negative',
                label: t('reports.negative'),
                color: palette.negative,
              },
            ]}
            formatLabel={number}
            ariaLabel={t('reports.trendAria')}
          />
        ) : (
          <EmptyChart message={t('reports.noSentimentData')} />
        )}
      </ChartCard>
      <ChartCard title={t('reports.analysisRecords')}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <caption className="sr-only">
              {t('reports.analysisRecords')}
            </caption>
            <thead className="border-b border-border text-xs uppercase tracking-wide text-text-muted">
              <tr>
                {[
                  ['reviewDate', 'date'],
                  ['sourceType', 'source'],
                  ['status', 'status'],
                  ['sentiment', 'sentiment'],
                  ['confidence', 'confidence'],
                ].map(([key, label]) => (
                  <th key={key} scope="col" className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => changeSort(key)}
                      className="font-semibold hover:text-brand"
                    >
                      {t(`reports.${label}`)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedRecords.map((record, index) => (
                <tr
                  key={`${record.reviewDate}-${record.sourceType}-${index}`}
                  className="border-b border-border last:border-0"
                >
                  <td className="px-3 py-3">
                    {new Date(record.reviewDate).toLocaleDateString()}
                  </td>
                  <td className="px-3 py-3">
                    {record.sourceType === 'HOTEL'
                      ? t('reports.hotel')
                      : t('reports.restaurant')}
                  </td>
                  <td className="px-3 py-3">
                    {t(`reports.${record.status.toLowerCase()}`)}
                  </td>
                  <td className="px-3 py-3">
                    {record.sentiment
                      ? t(`reports.${record.sentiment.toLowerCase()}`)
                      : t('reports.notAvailable')}
                  </td>
                  <td className="px-3 py-3">
                    {record.confidence == null
                      ? t('reports.notAvailable')
                      : percentage(Number(record.confidence) * 100)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!sortedRecords.length && (
            <EmptyChart message={t('reports.noFilteredResults')} />
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
          <span>
            {t('reports.pageOf', {
              page,
              total: report.pagination.totalPages || 1,
            })}{' '}
            Â· {report.pagination.total} {t('reports.records')}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPage((current) => current - 1)}
              disabled={page <= 1}
              className="rounded-control border border-border px-3 py-2 font-semibold disabled:opacity-50"
            >
              {t('reports.previousPage')}
            </button>
            <button
              type="button"
              onClick={() => setPage((current) => current + 1)}
              disabled={page >= (report.pagination.totalPages || 1)}
              className="rounded-control border border-border px-3 py-2 font-semibold disabled:opacity-50"
            >
              {t('reports.nextPage')}
            </button>
          </div>
        </div>
      </ChartCard>
    </section>
  );
}

function ReportHeader({ view, period, setPeriod, onRefresh, fetching, t }) {
  const title =
    view === 'sentiment'
      ? t('reports.sentimentTitle')
      : view === 'revenue'
        ? t('reports.revenueTitle')
        : view === 'inventory'
          ? t('reports.inventoryTitle')
          : t('reports.title');
  return (
    <>
      <header className="rounded-card border border-[#080808] bg-[#080808] px-6 py-6 text-white shadow-card">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-champagne">
              {t('reports.eyebrow')}
            </p>
            <h1 className="mt-1 font-heading text-3xl font-bold">{title}</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-white/75">
              {t('reports.description')}
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[170px] text-sm font-semibold">
              <span className="mb-2 block text-white/75">
                {t('reports.period')}
              </span>
              <select
                value={period}
                onChange={(event) => setPeriod(event.target.value)}
                className="w-full rounded-control border border-white/20 bg-white px-3 py-2.5 text-text"
              >
                {periods.map(([value, key]) => (
                  <option key={value} value={value}>
                    {t(key)}
                  </option>
                ))}
              </select>
            </label>
            <RefreshButton fetching={fetching} onClick={onRefresh} t={t} />
          </div>
        </div>
      </header>
      <nav className="flex flex-wrap gap-2" aria-label={t('reports.eyebrow')}>
        <Link
          to="/staff/reports"
          className={`rounded-full px-4 py-2 text-sm font-semibold ${view === 'overview' ? 'bg-brand text-white' : 'border border-border bg-white text-text-secondary'}`}
        >
          {t('reports.overview')}
        </Link>
        <Link
          to="/staff/reports/revenue"
          className={`rounded-full px-4 py-2 text-sm font-semibold ${view === 'revenue' ? 'bg-brand text-white' : 'border border-border bg-white text-text-secondary'}`}
        >
          {t('reports.revenue')}
        </Link>
        <Link
          to="/staff/reports/inventory"
          className={`rounded-full px-4 py-2 text-sm font-semibold ${view === 'inventory' ? 'bg-brand text-white' : 'border border-border bg-white text-text-secondary'}`}
        >
          {t('reports.inventory')}
        </Link>
        <Link
          to="/staff/reports/sentiment"
          className={`rounded-full px-4 py-2 text-sm font-semibold ${view === 'sentiment' ? 'bg-brand text-white' : 'border border-border bg-white text-text-secondary'}`}
        >
          {t('reports.sentiment')}
        </Link>
      </nav>
    </>
  );
}

export default function ReportsPage({ view = 'overview' }) {
  const { t } = useTranslation();
  const [period, setPeriod] = useState('DAILY');
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    sourceType: '',
    status: '',
  });
  const overview = useGetReportsOverviewQuery(period, {
    skip: view !== 'overview',
  });
  const revenue = useGetRevenueReportQuery(period, {
    skip: view !== 'revenue',
  });
  const inventory = useGetInventoryReportQuery(period, {
    skip: view !== 'inventory',
  });
  const sentiment = useGetSentimentReportQuery(
    { period, ...filters, page, limit: 10 },
    { skip: view !== 'sentiment' },
  );
  const sentimentForOverview = useGetSentimentReportQuery(
    { period, page: 1, limit: 1 },
    { skip: view !== 'overview' },
  );
  const state =
    view === 'overview'
      ? overview
      : view === 'revenue'
        ? revenue
        : view === 'inventory'
          ? inventory
          : sentiment;
  const report = state.data?.data?.report;
  const executiveSentiment = sentimentForOverview.data?.data?.report;
  const refresh = () => {
    state.refetch();
    if (view === 'overview') sentimentForOverview.refetch();
  };
  const titlePeriod = reportPeriodLabel(period, t);
  useEffect(() => {
    setPage(1);
  }, [
    period,
    filters.startDate,
    filters.endDate,
    filters.sourceType,
    filters.status,
  ]);
  return (
    <main className="space-y-6">
      <ReportHeader
        view={view}
        period={period}
        setPeriod={setPeriod}
        onRefresh={refresh}
        fetching={state.isFetching}
        t={t}
      />
      <State
        loading={state.isLoading}
        error={state.isError ? state.error : null}
        onRetry={refresh}
        t={t}
      />
      {!state.isLoading && !state.isError && report && (
        <>
          {view === 'revenue' && (
            <RevenueSection
              report={report}
              period={period}
              t={t}
              refresh={state}
            />
          )}
          {view === 'inventory' && (
            <InventorySection
              report={report}
              period={period}
              t={t}
              refresh={state}
            />
          )}
          {view === 'sentiment' && (
            <SentimentSection
              report={report}
              period={period}
              filters={filters}
              setFilters={setFilters}
              page={page}
              setPage={setPage}
              t={t}
              refresh={state}
            />
          )}
          {view === 'overview' && (
            <section className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-heading text-2xl font-bold text-brand">
                    {t('Report Executive Overview')}
                  </h2>
                  <p className="text-sm text-text-secondary">
                    {t('reports.selectedPeriod')}: {titlePeriod}
                  </p>
                </div>
                <RefreshButton
                  fetching={state.isFetching}
                  onClick={refresh}
                  t={t}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Metric
                  icon={CircleDollarSign}
                  label={t('reports.collected')}
                  value={
                    report.revenue
                      ? money(report.revenue.current.collected.amount)
                      : t('reports.notAvailable')
                  }
                  detail={
                    report.revenue
                      ? t('reports.revenueAvailable')
                      : t('reports.notAvailable')
                  }
                />
                <Metric
                  icon={TrendingUp}
                  label={t('reports.outstanding')}
                  value={
                    report.revenue
                      ? money(report.revenue.outstanding.amount)
                      : t('reports.notAvailable')
                  }
                />
                <Metric
                  icon={Boxes}
                  label={t('reports.consumed')}
                  value={
                    report.inventory
                      ? number(
                          report.inventory.current.consumption.reduce(
                            (sum, row) => sum + Number(row.quantity || 0),
                            0,
                          ),
                        )
                      : t('reports.notAvailable')
                  }
                />
                <Metric
                  icon={TrendingDown}
                  label={t('reports.positivePercentage')}
                  value={
                    executiveSentiment
                      ? percentage(
                          executiveSentiment.overview.positivePercentage,
                        )
                      : t('reports.notAvailable')
                  }
                  detail={
                    executiveSentiment
                      ? `${executiveSentiment.overview.positive} ${t('reports.records')}`
                      : t('reports.sentimentPermissionRequired')
                  }
                />
              </div>
              {report.revenue && (
                <RevenueSection
                  report={report.revenue}
                  period={period}
                  t={t}
                  refresh={overview}
                />
              )}
              {report.inventory && (
                <InventorySection
                  report={report.inventory}
                  period={period}
                  t={t}
                  refresh={overview}
                />
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}
