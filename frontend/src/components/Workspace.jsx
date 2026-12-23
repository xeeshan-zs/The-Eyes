import { useState } from 'react';
import { Upload, FileDown, Trash2, Bookmark, BookmarkCheck, RotateCw, X, GitCompare } from 'lucide-react';
import { describeResult } from '../resultCard';
import { exportCSV, modelName } from '../scans';

const time = value => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

function Scores({ result }) {
  const { headline, photoScore, aiScore } = describeResult(result);
  return <>
    <strong>{headline}</strong>
    <div className="bar" aria-hidden="true"><span style={{ width: photoScore + '%' }}/></div>
    <small>Photo {photoScore}% · AI {aiScore}%</small>
  </>;
}

function Comparison({ pair, onClose }) {
  const rows = [
    ['AI score', r => describeResult(r).aiScore + '%'],
    ['Size', r => r.diagnostics?.dimensions?.join(' × ')],
    ['Spectral slope', r => r.diagnostics?.spectral_slope_alpha],
    ['High-frequency energy', r => r.diagnostics?.high_freq_ratio != null && (100 * r.diagnostics.high_freq_ratio).toFixed(1) + '%'],
    ['Model used', modelName],
  ];
  return <section className="details compare" aria-label="Comparison">
    <div className="bar-row"><h2>Side by side</h2>
      <button className="icon-button" aria-label="Close comparison" onClick={onClose}><X/></button></div>
    <div className="pair">
      {pair.map(scan => <figure key={scan.id}>
        <figcaption><span className="clip" title={scan.file.name}>{scan.file.name}</span></figcaption>
        <img src={scan.url} alt={scan.file.name}/>
        {scan.result.fft_spectrum_image && <img src={scan.result.fft_spectrum_image} alt={`Frequency spectrum of ${scan.file.name}`}/>}
      </figure>)}
    </div>
    <table>
      <thead><tr><th scope="col">Measurement</th>{pair.map((s, i) => <th scope="col" key={s.id}>{i ? 'Right' : 'Left'}</th>)}</tr></thead>
      <tbody>{rows.map(([label, read]) => <tr key={label}><th scope="row">{label}</th>
        {pair.map(s => <td key={s.id}>{read(s.result) || '–'}</td>)}</tr>)}</tbody>
    </table>
  </section>;
}

export default function Workspace({ scans, open, remove, bookmark, choose, loading, cancel, retry }) {
  const [picked, setPicked] = useState([]);
  const [comparing, setComparing] = useState(false);
  const done = scans.filter(s => s.result);
  const waiting = scans.filter(s => s.pending).length;
  const pair = picked.map(id => done.find(s => s.id === id)).filter(Boolean);
  const unsaved = scans.filter(s => !s.saved && !s.pending);

  function pick(id) {
    setComparing(false);
    // A third pick replaces the older of the two.
    setPicked(ids => ids.includes(id) ? ids.filter(i => i !== id) : [...ids, id].slice(-2));
  }

  if (!scans.length) return <div className="workspace empty">
    <h1>My scans</h1>
    <p className="intro">Images you check appear here. Choose up to 12 at once.</p>
    <button className="action primary" onClick={choose}><Upload/>Choose images</button>
  </div>;

  return <div className="workspace">
    <div className="bar-row">
      <h1>My scans</h1>
      <div className="actions">
        {loading ? <button className="action" onClick={cancel}><X/>Cancel scan</button> :
          <button className="action primary" onClick={choose}><Upload/>Add images</button>}
        <button className="action" disabled={!done.length} onClick={() => exportCSV(done)}><FileDown/>Export CSV</button>
      </div>
    </div>
    <p className="hint" role="status">{waiting ? `${waiting} ${waiting === 1 ? 'image' : 'images'} left to check.` :
      'Scans disappear when you close this tab. Save the ones you want to keep on this device.'}</p>
    {done.length > 1 && <div className="compare-bar">
      <span>{pair.length === 2 ? 'Two scans selected.' : 'Select two scans to compare them.'}</span>
      <button className="action" disabled={pair.length !== 2} onClick={() => setComparing(true)}><GitCompare/>Compare</button>
    </div>}
    {comparing && pair.length === 2 && <Comparison pair={pair} onClose={() => setComparing(false)}/>}
    <ul className="scans">
      {scans.map(scan => <li key={scan.id}>
        <button className="thumb" disabled={!scan.result} onClick={() => open(scan)} aria-label={`Open result for ${scan.file.name}`}>
          <img src={scan.url} alt="" onError={e => { e.currentTarget.style.visibility = 'hidden'; }}/>
        </button>
        <div className="scan-body">
          <span className="clip" title={scan.file.name}>{scan.file.name}</span>
          {scan.result ? <Scores result={scan.result}/> :
            <strong role={scan.error ? 'alert' : undefined}>{scan.error || (scan.running ? 'Checking…' : 'Waiting')}</strong>}
          <small>{time(scan.time)}{scan.sample && ` · Label: ${scan.sample}`}</small>
          {!scan.pending && <div className="scan-tools">
            {scan.result ? <>
              {done.length > 1 && <label><input type="checkbox" checked={picked.includes(scan.id)} onChange={() => pick(scan.id)}/>Compare</label>}
              <button disabled={scan.saving} aria-pressed={!!scan.saved} onClick={() => bookmark(scan)}>
                {scan.saved ? <BookmarkCheck/> : <Bookmark/>}{scan.saved ? 'Saved' : 'Save'}</button>
            </> : <button disabled={loading} onClick={() => retry(scan)}><RotateCw/>Try again</button>}
            <button className="icon-button" aria-label={`Remove ${scan.file.name}`} title="Remove" onClick={() => remove([scan])}><Trash2/></button>
          </div>}
        </div>
      </li>)}
    </ul>
    {!loading && unsaved.length > 1 && <button className="text-link" onClick={() => remove(unsaved)}>Clear {unsaved.length} unsaved scans</button>}
  </div>;
}
