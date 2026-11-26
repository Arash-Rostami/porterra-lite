'use client';
import { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';
import { chartGridColor, chartTextColor, usePalette } from '../../lib/theme.js';

export default function ChartCard({ title, type, labels, data, colors, dark, unit, onSelect }) {
  const { palette } = usePalette();
  const canvasRef = useRef(null);
  const chartRef = useRef(null);
  const selectRef = useRef(onSelect);

  useEffect(() => {
    selectRef.current = onSelect;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const style = getComputedStyle(canvas);
    const fills = colors.map((c) => style.getPropertyValue(c).trim());
    const doughnut = type === 'doughnut';
    const suffix = unit ? ` ${unit}` : '';
    chartRef.current = new Chart(canvas, {
      type,
      data: {
        labels,
        datasets: [doughnut
          ? { data, backgroundColor: fills, borderWidth: 2, borderColor: dark ? '#182229' : '#fff' }
          : { data, backgroundColor: fills, borderRadius: 6, maxBarThickness: 34 }],
      },
      options: {
        maintainAspectRatio: false,
        plugins: doughnut
          ? { legend: { position: 'bottom', labels: { color: chartTextColor(dark), font: { family: 'Vazirmatn', size: 11 }, padding: 12, boxWidth: 10 } } }
          : { legend: { display: false }, tooltip: { callbacks: { label: (c) => c.parsed.y.toLocaleString('en-US') + suffix } } },
        ...(doughnut ? { cutout: '62%' } : {
          scales: {
            x: { grid: { display: false }, ticks: { color: chartTextColor(dark), font: { family: 'Vazirmatn', size: 11 } } },
            y: { grid: { color: chartGridColor(dark) }, ticks: { color: chartTextColor(dark), precision: 0, font: { family: 'JetBrains Mono', size: 10 } } },
          },
        }),
      },
    });
    canvas.onclick = (evt) => {
      if (!selectRef.current) return;
      const points = chartRef.current.getElementsAtEventForMode(evt, 'nearest', { intersect: true }, true);
      if (points.length) selectRef.current(points[0].index);
    };
    return () => chartRef.current?.destroy();
  }, [type, labels, data, colors, dark, unit, palette]);

  return (
    <div className="crm-section">
      <div className="crm-section-title">{title}</div>
      <div className="crm-chart-canvas-wrap"><canvas ref={canvasRef}></canvas></div>
      {onSelect && (
        <div className="crm-chart-chips">
          {labels.map((l, i) => (
            <button key={l} type="button" className="crm-chart-chip" onClick={() => onSelect(i)}>{l} ({data[i].toLocaleString('en-US')})</button>
          ))}
        </div>
      )}
    </div>
  );
}
