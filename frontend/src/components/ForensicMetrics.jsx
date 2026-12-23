export default function ForensicMetrics({ result }) {
  const d = result.diagnostics ?? {};
  const percent = v => v == null ? null : (100 * v).toFixed(1) + '%';
  const values = [
    ['Spectral slope', d.spectral_slope_alpha, 'How fast the signal fades at higher frequencies.'],
    ['High-frequency energy', percent(d.high_freq_ratio), 'Average strength of fine detail in the spectrum.'],
    ['Spectral entropy', percent(d.spectral_entropy), 'How widely the signal spreads across frequencies.'],
    ['Processing time', result.processing_time_ms != null ? Math.round(result.processing_time_ms) + ' ms' : null,
      'Time spent on the server, excluding the upload.'],
  ];
  return <dl className="measurements">
    {values.filter(([,value]) => value != null).map(([title,value,detail]) =>
      <div key={title}><dt>{title}</dt><dd><strong>{value}</strong><small>{detail}</small></dd></div>)}
  </dl>;
}
