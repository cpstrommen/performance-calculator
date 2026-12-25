import { useEffect, useId, useRef, useState } from "react";

export interface Series {
  name: string;
  color: string;
  points: { x: number; y: number }[];
  dashed?: boolean;
  fill?: boolean;
}
export function Chart({
  series,
  xLabel,
  yLabel,
  height = 270,
  marker,
  dots = [],
  showLegend = true,
  xDomain,
  yDomain,
  onPickX,
  digits = 1,
}: {
  series: Series[];
  onPickX?: (value: number) => void;
  digits?: number;
  xLabel: string;
  yLabel: string;
  height?: number;
  dots?: { x: number; y: number; label: string; color: string }[];
  showLegend?: boolean;
  marker?: { x: number; y: number; label: string };
  xDomain?: [number, number];
  yDomain?: [number, number];
}) {
  const id = useId().replace(/:/g, "");
  const [hover, setHover] = useState<{
    x: number;
    y: number;
    name: string;
  } | null>(null);
  const points = series
    .flatMap((s) => s.points)
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(760);
  const hasPoints = points.length > 0;
  useEffect(() => setHover(null), [series]);
  useEffect(() => {
    if (!container.current) return;
    const observer = new ResizeObserver((entries) =>
      setWidth(Math.max(280, Math.min(760, entries[0].contentRect.width))),
    );
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [hasPoints]);
  if (!points.length)
    return (
      <div className="chart-empty">
        Adjust the inputs to generate this curve.
      </div>
    );
  const W = width,
    H = height,
    left = 62,
    right = 24,
    top = 22,
    bottom = 43;
  const xMin = xDomain?.[0] ?? Math.min(...points.map((p) => p.x));
  const xMax = xDomain?.[1] ?? Math.max(...points.map((p) => p.x));
  const yMin = yDomain?.[0] ?? Math.min(0, ...points.map((p) => p.y));
  const yMax = yDomain?.[1] ?? Math.max(...points.map((p) => p.y)) * 1.1;
  const px = (x: number) =>
    left + ((x - xMin) / (xMax - xMin || 1)) * (W - left - right);
  const py = (y: number) =>
    H - bottom - ((y - yMin) / (yMax - yMin || 1)) * (H - top - bottom);
  const path = (ps: { x: number; y: number }[]) =>
    ps.map((p, i) => `${i ? "L" : "M"}${px(p.x)},${py(p.y)}`).join(" ");
  const format = (x: number) =>
    Math.abs(x) >= 1000
      ? Math.round(x).toLocaleString()
      : Number(x.toFixed(digits)).toString();
  return (
    <div className="chart" ref={container}>
      <div className="chart-axis-name">{yLabel}</div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${yLabel} versus ${xLabel}`}
        style={onPickX ? { cursor: "crosshair" } : undefined}
        onClick={
          onPickX
            ? (event) => {
                const matrix = event.currentTarget.getScreenCTM();
                if (!matrix) return;
                const p = new DOMPoint(
                  event.clientX,
                  event.clientY,
                ).matrixTransform(matrix.inverse());
                if (
                  p.x < left ||
                  p.x > W - right ||
                  p.y < top ||
                  p.y > H - bottom
                )
                  return;
                onPickX(
                  xMin + ((xMax - xMin) * (p.x - left)) / (W - left - right),
                );
              }
            : undefined
        }
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <clipPath id={id}>
            <rect
              x={left}
              y={top}
              width={W - left - right}
              height={H - top - bottom}
            />
          </clipPath>
        </defs>
        {Array.from({ length: 5 }, (_, i) => {
          const y = yMin + ((yMax - yMin) * i) / 4;
          return (
            <g key={"y" + i}>
              <line
                x1={left}
                x2={W - right}
                y1={py(y)}
                y2={py(y)}
                className="gridline"
              />
              <text x={left - 12} y={py(y) + 4} textAnchor="end">
                {format(y)}
              </text>
            </g>
          );
        })}
        {Array.from({ length: 6 }, (_, i) => {
          const x = xMin + ((xMax - xMin) * i) / 5;
          return (
            <g key={"x" + i}>
              <line
                y1={top}
                y2={H - bottom}
                x1={px(x)}
                x2={px(x)}
                className="gridline vertical"
              />
              <text x={px(x)} y={H - 19} textAnchor="middle">
                {format(x)}
              </text>
            </g>
          );
        })}
        <g clipPath={`url(#${id})`}>
          {series.map((s) => (
            <g key={s.name}>
              {s.fill && (
                <path
                  d={`${path(s.points)} L${px(s.points.at(-1)!.x)},${py(yMin)} L${px(s.points[0].x)},${py(yMin)} Z`}
                  fill={s.color}
                  opacity=".07"
                />
              )}
              <path
                d={path(s.points)}
                fill="none"
                stroke={s.color}
                strokeWidth="2.5"
                strokeDasharray={s.dashed ? "6 5" : undefined}
              />
              {s.points
                .filter(
                  (_, i) =>
                    i % Math.max(1, Math.floor(s.points.length / 50)) === 0,
                )
                .map((p, i) => (
                  <circle
                    key={i}
                    cx={px(p.x)}
                    cy={py(p.y)}
                    r="7"
                    fill="transparent"
                    onMouseEnter={() => setHover({ ...p, name: s.name })}
                  />
                ))}
            </g>
          ))}
          {marker && (
            <g>
              <line
                x1={px(marker.x)}
                x2={px(marker.x)}
                y1={top}
                y2={H - bottom}
                stroke="var(--chart-marker)"
                strokeDasharray="3 4"
              />
              <circle
                cx={px(marker.x)}
                cy={py(marker.y)}
                r="6"
                fill="var(--chart-marker)"
                stroke="var(--text)"
                strokeWidth="3"
              />
            </g>
          )}
        </g>
        {dots.map((d) => (
          <circle
            key={d.label}
            aria-label={d.label}
            cx={px(d.x)}
            cy={py(d.y)}
            r={6}
            fill={d.color}
            stroke="var(--panel)"
            strokeWidth={1.5}
          >
            <title>
              {d.label} · {format(d.x)}, {format(d.y)}
            </title>
          </circle>
        ))}
        {marker && (
          <text
            x={Math.min(W - 110, Math.max(left + 6, px(marker.x) + 9))}
            y={top + 10}
            className="chart-marker-label"
          >
            {marker.label}
          </text>
        )}
      </svg>
      <div className="chart-x-name">{xLabel}</div>
      {showLegend && (
        <div className="chart-legend">
          {series.map((s) => (
            <span key={s.name}>
              <i style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
          <span className="chart-tooltip">
            {hover
              ? `${hover.name}: ${format(hover.x)}, ${format(hover.y)}`
              : "Hover over a curve to inspect"}
          </span>
        </div>
      )}
    </div>
  );
}
