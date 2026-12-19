/* Chart primitives share the report palette and are intentionally exported for report sections. */
/* eslint-disable react-hooks/immutability, react-refresh/only-export-components */
export const palette = {
  gold: 'var(--color-secondary)',
  brand: 'var(--color-brand)',
  positive: '#21845a',
  negative: '#c43d3d',
  warning: '#b7791f',
  slate: '#697078',
  muted: 'var(--color-border)',
  soft: 'var(--color-brand-soft)',
};

export function ChartCard({ title, subtitle, children, action }) {
  return (
    <section className="rounded-card border border-border bg-white p-5 shadow-card">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-xl font-bold text-brand">{title}</h2>
          {subtitle && (
            <p className="mt-1 text-sm text-text-muted">{subtitle}</p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function EmptyChart({ message }) {
  return (
    <div className="flex min-h-40 items-center justify-center rounded-control bg-surface-muted px-4 text-center text-sm text-text-muted">
      {message}
    </div>
  );
}
export function Legend({ items }) {
  return (
    <div className="mb-4 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-text-secondary">
      {items.map((item) => (
        <span key={item.label}>
          <span
            className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: item.color }}
          />
          {item.label}
        </span>
      ))}
    </div>
  );
}

export function DonutChart({ items, centerLabel, centerValue, ariaLabel }) {
  const total = items.reduce((sum, item) => sum + Number(item.value || 0), 0);
  if (!total) return null;
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="flex flex-wrap items-center justify-center gap-8">
      <div className="relative h-48 w-48" role="img" aria-label={ariaLabel}>
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          {items.map((item) => {
            const length = (circumference * Number(item.value || 0)) / total;
            const currentOffset = offset;
            offset += length;
            return (
              <circle
                key={item.label}
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth="18"
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-currentOffset}
              >
                <title>{`${item.label}: ${item.value} (${((Number(item.value || 0) / total) * 100).toFixed(1)}%)`}</title>
              </circle>
            );
          })}
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <strong className="font-heading text-2xl text-brand">
            {centerValue}
          </strong>
          <span className="text-xs text-text-muted">{centerLabel}</span>
        </span>
      </div>
      <div className="space-y-3 text-sm">
        {items.map((item) => (
          <div
            key={item.label}
            className="flex min-w-48 items-center justify-between gap-5"
          >
            <span>
              <span
                className="mr-2 inline-block h-3 w-3 rounded-full"
                style={{ backgroundColor: item.color }}
              />
              {item.label}
            </span>
            <strong className="text-brand">
              {item.value}{' '}
              <span className="font-normal text-text-muted">
                ({((Number(item.value || 0) / total) * 100).toFixed(1)}%)
              </span>
            </strong>
          </div>
        ))}
      </div>
    </div>
  );
}

export function LineChart({
  rows,
  series,
  formatLabel,
  xLabel,
  yLabel,
  ariaLabel,
}) {
  if (!rows.length) return null;
  xLabel = xLabel || 'Date';
  yLabel = yLabel || series[0]?.label || 'Value';
  const width = 760;
  const height = 290;
  const pad = { top: 28, right: 28, bottom: 58, left: 58 };
  const values = rows.flatMap((row) =>
    series.map((item) => Number(row[item.key] || 0)),
  );
  const max = Math.max(...values, 1);
  const x = (index) =>
    rows.length === 1
      ? width / 2
      : pad.left + (index * (width - pad.left - pad.right)) / (rows.length - 1);
  const y = (value) =>
    height -
    pad.bottom -
    (Number(value || 0) / max) * (height - pad.top - pad.bottom);
  const path = (key) =>
    rows
      .map((row, index) => `${index ? 'L' : 'M'} ${x(index)} ${y(row[key])}`)
      .join(' ');
  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="min-w-[560px] w-full"
        role="img"
        aria-label={ariaLabel}
      >
        <text
          x="20"
          y={height / 2}
          textAnchor="middle"
          fontSize="15"
          transform={`rotate(-90 14 ${height / 2})`}
          fill="currentColor"
        >
          {yLabel}
        </text>
        <text
          x={width / 2}
          y={height - 5}
          textAnchor="middle"
          fontSize="15"
          fill="currentColor"
        >
          {xLabel}
        </text>
        <line
          x1={pad.left}
          y1={height - pad.bottom}
          x2={width - pad.right}
          y2={height - pad.bottom}
          stroke={palette.muted}
        />
        {[0, 0.5, 1].map((ratio) => (
          <g key={ratio}>
            <line
              x1={pad.left}
              y1={y(max * ratio)}
              x2={width - pad.right}
              y2={y(max * ratio)}
              stroke={palette.soft}
            />
            <text
              x={pad.left - 8}
              y={y(max * ratio) + 3}
              textAnchor="end"
              fontSize="10"
              fill="currentColor"
            >
              {formatLabel(max * ratio)}
            </text>
          </g>
        ))}
        {series.map((item) => (
          <path
            key={item.key}
            d={path(item.key)}
            fill="none"
            stroke={item.color}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {rows.map((row, index) => (
          <g key={`${row.date}-${index}`}>
            <text
              x={x(index)}
              y={height - 27}
              textAnchor="middle"
              fontSize="10"
              fill="currentColor"
            >
              {row.date}
            </text>
            {series.map((item) => (
              <circle
                key={item.key}
                cx={x(index)}
                cy={y(row[item.key])}
                r="3.5"
                fill={item.color}
              >
                <title>{`${row.date} · ${item.label}: ${formatLabel(row[item.key])}`}</title>
              </circle>
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}

export function GroupedBars({
  rows,
  series,
  formatValue,
  xLabel,
  yLabel,
  ariaLabel,
  horizontal = false,
}) {
  if (!rows.length) return null;
  xLabel = xLabel || 'Category';
  yLabel = yLabel || series[0]?.label || 'Value';
  const labels = rows.map(
    (row) =>
      row.label ||
      row.sourceType ||
      row.category ||
      row.name ||
      row.type ||
      '—',
  );
  const max = Math.max(
    ...rows.flatMap((row) => series.map((item) => Number(row[item.key] || 0))),
    1,
  );
  if (horizontal)
    return (
      <div className="space-y-3" role="img" aria-label={ariaLabel}>
        {rows.map((row, index) => (
          <div key={`${labels[index]}-${index}`}>
            <div className="mb-1 flex justify-between gap-3 text-xs">
              <span className="max-w-[60%] truncate font-semibold text-text-secondary">
                {labels[index]}
              </span>
              <span className="text-text-muted">
                {formatValue(row[series[0].key])}
              </span>
            </div>
            <div className="h-6 overflow-hidden rounded-control bg-brand-soft">
              <div
                className="h-full rounded-control bg-secondary"
                style={{
                  width: `${(Number(row[series[0].key] || 0) / max) * 100}%`,
                }}
              >
                <span className="sr-only">
                  {xLabel}: {formatValue(row[series[0].key])}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  const width = 760;
  const height = 300;
  const pad = { top: 28, right: 24, bottom: 58, left: 44 };
  const groupWidth = (width - pad.left - pad.right) / rows.length;
  const barWidth = Math.max(8, Math.min(28, groupWidth / (series.length + 2)));
  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="min-w-[560px] w-full"
        role="img"
        aria-label={ariaLabel}
      >
        <text
          x="14"
          y={height / 2}
          textAnchor="middle"
          fontSize="11"
          transform={`rotate(-90 14 ${height / 2})`}
          fill="currentColor"
        >
          {yLabel}
        </text>
        <text
          x={width / 2}
          y={height - 5}
          textAnchor="middle"
          fontSize="11"
          fill="currentColor"
        >
          {xLabel}
        </text>
        <line
          x1={pad.left}
          y1={height - pad.bottom}
          x2={width - pad.right}
          y2={height - pad.bottom}
          stroke={palette.muted}
        />
        {rows.map((row, rowIndex) => (
          <g key={`${labels[rowIndex]}-${rowIndex}`}>
            {series.map((item, seriesIndex) => {
              const value = Number(row[item.key] || 0);
              const barHeight = (value / max) * (height - pad.top - pad.bottom);
              const x =
                pad.left +
                rowIndex * groupWidth +
                groupWidth / 2 +
                (seriesIndex - (series.length - 1) / 2) * barWidth -
                barWidth / 2;
              return (
                <rect
                  key={item.key}
                  x={x}
                  y={height - pad.bottom - barHeight}
                  width={barWidth - 2}
                  height={barHeight}
                  rx="3"
                  fill={item.color}
                >
                  <title>{`${labels[rowIndex]} · ${item.label}: ${formatValue(value)}`}</title>
                </rect>
              );
            })}
            <text
              x={pad.left + rowIndex * groupWidth + groupWidth / 2}
              y={height - 26}
              textAnchor="middle"
              fontSize="10"
              fill="currentColor"
            >
              {labels[rowIndex].length > 18
                ? `${labels[rowIndex].slice(0, 16)}…`
                : labels[rowIndex]}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
