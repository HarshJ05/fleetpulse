// Thin wrappers around Recharts so every chart shares the same look, in either theme
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts';
import { useColors } from '../theme.js';

const FONT = 'Barlow, system-ui, sans-serif';

// Axis, grid and tooltip styles for the current theme (SVG attributes can't read CSS variables)
export function useChartStyle() {
  const c = useColors();
  return {
    c,
    axis: { fontSize: 12, fill: c.ink2, fontFamily: FONT, fontVariantNumeric: 'tabular-nums' },
    grid: { stroke: c.grid, vertical: false },
    axisLine: { stroke: c.axis },
    tooltip: {
      contentStyle: { background: c.panel, border: `1px solid ${c.line}`, borderRadius: 4, fontSize: 13, fontFamily: FONT, color: c.ink },
      labelStyle: { color: c.ink, fontWeight: 600 },
      itemStyle: { color: c.ink },
    },
  };
}

export function LineSeries({ data, x, series, height = 240, xFormat, yUnit, refLine }) {
  const { c, axis, grid, axisLine, tooltip } = useChartStyle();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 24, bottom: 0, left: -8 }}>
        <CartesianGrid {...grid} />
        <XAxis dataKey={x} tick={axis} tickFormatter={xFormat} minTickGap={32} interval="preserveStartEnd" axisLine={axisLine} tickLine={false} />
        <YAxis tick={axis} axisLine={false} tickLine={false} unit={yUnit} width={56} />
        <Tooltip {...tooltip} labelFormatter={xFormat} />
        {refLine && <ReferenceLine y={refLine.y} stroke={c.stop} strokeDasharray="4 3" label={{ value: refLine.label, fontSize: 12, fill: c.stopInk, position: 'insideTopRight' }} />}
        {series.map((s) => (
          <Line key={s.key} type="linear" dataKey={s.key} name={s.name} stroke={s.color || c.series} strokeWidth={2} dot={false} isAnimationActive={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function BarSeries({ data, x, y, name, color, height = 240, xFormat, layout = 'horizontal' }) {
  const { c, axis, grid, axisLine, tooltip } = useChartStyle();
  const vertical = layout === 'vertical';
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout={layout} margin={{ top: 8, right: 24, bottom: 0, left: vertical ? 8 : -8 }}>
        <CartesianGrid {...grid} horizontal={!vertical} vertical={vertical} />
        {vertical ? (
          <>
            <XAxis type="number" tick={axis} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey={x} tick={axis} width={92} axisLine={false} tickLine={false} />
          </>
        ) : (
          <>
            <XAxis dataKey={x} tick={axis} tickFormatter={xFormat} axisLine={axisLine} tickLine={false} minTickGap={32} interval="preserveStartEnd" />
            <YAxis tick={axis} axisLine={false} tickLine={false} width={56} />
          </>
        )}
        <Tooltip {...tooltip} cursor={{ fill: c.grid }} labelFormatter={xFormat} />
        <Bar dataKey={y} name={name || y} fill={color === 'muted' ? c.series2 : color || c.series} radius={[2, 2, 0, 0]} isAnimationActive={false} maxBarSize={42} />
      </BarChart>
    </ResponsiveContainer>
  );
}
