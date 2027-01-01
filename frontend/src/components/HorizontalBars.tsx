interface HorizontalBarsProps {
  data: { label: string; value: number }[];
  formatValue: (value: number) => string;
  /** Las que sobran se suman en una fila "Otros", asi el total no cambia. */
  maxRows?: number;
}

/** Comparacion entre categorias con nombre (articulos, rubros): de mayor a menor. */
export function HorizontalBars({ data, formatValue, maxRows = 8 }: HorizontalBarsProps) {
  const sorted = [...data].sort((a, b) => b.value - a.value);
  const hasRest = sorted.length > maxRows;
  const rows = hasRest ? sorted.slice(0, maxRows - 1) : sorted;
  const rest = hasRest ? sorted.slice(maxRows - 1) : [];
  if (rest.length > 0) {
    rows.push({
      label: `Otros (${rest.length})`,
      value: rest.reduce((sum, d) => sum + d.value, 0),
    });
  }
  const max = Math.max(1, ...rows.map((d) => d.value));

  return (
    <ul className="hbars">
      {rows.map((d, i) => (
        <li key={`${d.label}-${i}`}>
          <span className="hbars-label">{d.label}</span>
          <span className="hbars-value">{formatValue(d.value)}</span>
          <span className="hbars-track">
            <span style={{ width: `${(d.value / max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}
