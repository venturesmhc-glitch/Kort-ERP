interface BarChartDatum {
  label: string;
  value: number;
}

interface BarChartProps {
  data: BarChartDatum[];
  color?: string;
  formatValue?: (value: number) => string;
}

const VIEW_WIDTH = 300;
const VIEW_HEIGHT = 160;
const BOTTOM_MARGIN = 24;
const MAX_LABELS = 6;

export function BarChart({ data, color = 'var(--chart-color-1)', formatValue }: BarChartProps) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const usableWidth = VIEW_WIDTH - 10;
  const barSlot = usableWidth / Math.max(data.length, 1);
  // Con muchas barras (un mes dia por dia) los textos se pisan: se rotula una
  // de cada tantas y solo el valor mas alto. El resto se ve al pasar el mouse.
  const labelStep = Math.ceil(data.length / MAX_LABELS);
  const maxIndex = data.findIndex((d) => d.value === max);
  const format = (value: number) => (formatValue ? formatValue(value) : String(value));

  return (
    <svg
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      className="chart-svg"
      role="img"
      aria-label="Grafico de barras"
    >
      <line
        x1={5}
        y1={VIEW_HEIGHT - BOTTOM_MARGIN}
        x2={VIEW_WIDTH - 5}
        y2={VIEW_HEIGHT - BOTTOM_MARGIN}
        stroke="var(--color-border)"
      />
      {data.map((d, i) => {
        const barHeight = (d.value / max) * (VIEW_HEIGHT - BOTTOM_MARGIN - 14);
        const x = 5 + i * barSlot + barSlot * 0.2;
        const width = barSlot * 0.6;
        const y = VIEW_HEIGHT - BOTTOM_MARGIN - barHeight;
        return (
          <g key={d.label}>
            <title>{`${d.label}: ${format(d.value)}`}</title>
            <rect
              x={5 + i * barSlot}
              y={0}
              width={barSlot}
              height={VIEW_HEIGHT}
              fill="transparent"
            />
            <rect x={x} y={y} width={width} height={barHeight} fill={color} rx={2} />
            {(labelStep === 1 || i === maxIndex) && (
              <text
                x={x + width / 2}
                y={y - 4}
                fontSize="10"
                textAnchor="middle"
                fill="var(--color-text)"
              >
                {format(d.value)}
              </text>
            )}
            {i % labelStep === 0 && (
              <text
                x={x + width / 2}
                y={VIEW_HEIGHT - BOTTOM_MARGIN + 14}
                fontSize="10"
                textAnchor="middle"
                fill="var(--color-text-muted)"
              >
                {d.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
