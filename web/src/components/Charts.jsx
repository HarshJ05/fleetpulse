// Thin wrappers around Recharts so every chart shares the same look
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts';

const axis = { fontSize: 11, fill: '#4a5b6b', fontFamily: 'Fira Code, monospace' };
const grid = { stroke: '#e6ebef', vertical: false };
const tooltip = {
  contentStyle: { border: '1px solid #d9e0e6', borderRadius: 6, fontSize: 12, fontFamily: 'Fira Sans, sans-serif', boxShadow: '0 4px 12px rgba(20,32,43,.08)' },
  labelStyle: { color: '#14202b', fontWeight: 500 },
};

export function LineSeries({ data, x, series, height = 240, xFormat, yUnit, refLine }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 24, bottom: 0, left: -8 }}>
        <CartesianGrid {...grid} />
        <XAxis dataKey={x} tick={axis} tickFormatter={xFormat} minTickGap={32} interval="preserveStartEnd" axisLine={{ stroke: '#bfc9d2' }} tickLine={false} />
        <YAxis tick={axis} axisLine={false} tickLine={false} unit={yUnit} width={56} />
        <Tooltip {...tooltip} labelFormatter={xFormat} />
        {refLine && <ReferenceLine y={refLine.y} stroke="#c62828" strokeDasharray="4 3" label={{ value: refLine.label, fontSize: 11, fill: '#9a1c1c', position: 'insideTopRight' }} />}
        {series.map((s) => (
          <Line key={s.key} type="linear" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} dot={false} isAnimationActive={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function BarSeries({ data, x, y, name, color = '#24557f', height = 240, xFormat, layout = 'horizontal' }) {
  const vertical = layout === 'vertical';
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout={layout} margin={{ top: 8, right: 24, bottom: 0, left: vertical ? 8 : -8 }}>
        <CartesianGrid {...grid} horizontal={!vertical} vertical={vertical} />
        {vertical ? (
          <>
            <XAxis type="number" tick={axis} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey={x} tick={{ ...axis, fontFamily: 'Fira Sans, sans-serif' }} width={92} axisLine={false} tickLine={false} />
          </>
        ) : (
          <>
            <XAxis dataKey={x} tick={axis} tickFormatter={xFormat} axisLine={{ stroke: '#bfc9d2' }} tickLine={false} minTickGap={32} interval="preserveStartEnd" />
            <YAxis tick={axis} axisLine={false} tickLine={false} width={56} />
          </>
        )}
        <Tooltip {...tooltip} cursor={{ fill: 'rgba(36,85,127,.06)' }} labelFormatter={xFormat} />
        <Bar dataKey={y} name={name || y} fill={color} radius={[2, 2, 0, 0]} isAnimationActive={false} maxBarSize={42} />
      </BarChart>
    </ResponsiveContainer>
  );
}
