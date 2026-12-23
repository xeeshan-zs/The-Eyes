import { saveCard, describeResult } from '../resultCard';
import { analyze, modelName } from '../scans';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Upload, RotateCw, Crosshair, Download, Copy, Check, Bookmark, BookmarkCheck, Shrink } from 'lucide-react';
import VerdictBadge from './VerdictBadge';
import ForensicMetrics from './ForensicMetrics';
import ImageComparisonSlider from './ImageComparisonSlider';
import RadialProfileChart from './RadialProfileChart';

export default function ResultDashboard({ result, originalImagePreview, onNewImage, onTestAgain, onHome, sample, scan, onBookmark, onStability, loading }) {
  const [tab, setTab] = useState('Spectrum');
  const [guides, setGuides] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [copy, setCopy] = useState('Copy JSON');
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState('');
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);
  const { filename, diagnostics: d, fft_spectrum_image: spectrum } = result;

  async function download() {
    setSaveError(false);
    try { await saveCard(result, originalImagePreview, sample); }
    catch { setSaveError(true); }
  }

  async function testCompression() {
    const controller = request.current = new AbortController();
    setTesting(true);
    setTestError('');
    try {
      const { rows } = await analyze(scan.file, controller.signal, 'stability');
      if (!controller.signal.aborted) onStability(rows);
    } catch (e) {
      if (!controller.signal.aborted) setTestError(e.message);
    } finally { if (!controller.signal.aborted) setTesting(false); }
  }

  async function copyData() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(result, null, 2));
      setCopy('Copied');
    } catch { setCopy('Copy failed'); }
    setTimeout(() => setCopy('Copy JSON'), 2400);
  }

  return <article className="report">
    <div className="report-links">
      <button className="back" onClick={onHome}><ArrowLeft/>Back to my scans</button>
      <div className="exports">
        <button className="back" disabled={scan.saving} aria-pressed={!!scan.saved} onClick={onBookmark}>
          {scan.saved ? <BookmarkCheck/> : <Bookmark/>}{scan.saved ? 'Saved' : 'Save scan'}</button>
        <button className="back" onClick={download}><Download/>Save result</button>
      </div>
    </div>
    {saveError && <p role="alert">Couldn’t save the result. Try again in another browser.</p>}
    <section className="verdict">
      <div className="result-photo">
        <img src={originalImagePreview} alt="Image analyzed"/>
        <div><strong title={filename}>{filename}</strong><span>{d?.dimensions?.join(' × ')}</span></div>
      </div>
      <div className="decision">
        <VerdictBadge result={result} sample={sample}/>
        <div className="actions">
          <button className="action primary" onClick={onNewImage} disabled={loading}><Upload/>New image</button>
          <button className="action" onClick={onTestAgain} disabled={loading}><RotateCw/>Test again</button>
        </div>
      </div>
    </section>
    <section className="details">
      <h2>Inside the image</h2>
      {spectrum && <>
        <div className="views" role="group" aria-label="Analysis view">
          {['Spectrum','Compare', ...(d?.radial_profile?.length > 1 ? ['Frequency profile'] : [])].map(name =>
            <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}
        </div>
        {tab === 'Spectrum' ? <>
          <div className="pair">
            <figure><figcaption>Original</figcaption><img src={originalImagePreview} alt="Original"/></figure>
            <figure>
              <figcaption>2D FFT<button aria-pressed={guides} onClick={() => setGuides(!guides)}><Crosshair/>Guides</button></figcaption>
              <div className="spectrum">
                <img src={spectrum} alt="Frequency spectrum"/>
                {guides && <svg aria-hidden="true" viewBox="-100 -100 200 200" fill="none" stroke="#9dfdff" strokeWidth=".6" strokeDasharray="3 2">
                  <circle r="35"/><circle r="72"/><path d="M-100 0H100M0 -100V100"/>
                </svg>}
              </div>
            </figure>
          </div>
          <p>Brighter areas show stronger repeating patterns. The center represents broad changes in brightness. Fine details appear farther out.</p>
        </> : tab === 'Compare' ? <ImageComparisonSlider originalImage={originalImagePreview} fftImage={spectrum}/> :
          <RadialProfileChart diagnostics={d}/>}
      </>}
      <ForensicMetrics result={result}/>
      <div className="stability">
        <h2>Does the verdict hold up?</h2>
        <p>Messaging apps shrink and compress images. This checks two compressed copies of yours.</p>
        {scan.stability ? <table>
          <thead><tr><th scope="col">Copy</th><th scope="col">Verdict</th><th scope="col">AI score</th></tr></thead>
          <tbody>{[{ ...result, dimensions: d?.dimensions }, ...scan.stability].map((row, i) => {
            const { headline, aiScore } = describeResult(row);
            return <tr key={i}><th scope="row">{i ? `${row.dimensions.join(' × ')}, JPEG ${row.quality}` : 'Your image'}</th><td>{headline}</td><td>{aiScore}%</td></tr>;
          })}</tbody>
        </table> : <button className="action" disabled={testing} onClick={testCompression}><Shrink/>{testing ? 'Checking copies…' : 'Test compressed copies'}</button>}
        {testError && <p role="alert">{testError}</p>}
        <p><small>Model used: {modelName(result)}</small></p>
      </div>
      <div className="exports">
        {spectrum && <a href={spectrum} download={`fft_spectrum_${filename || 'image'}.png`}><Download/>Save spectrum</a>}
        <button onClick={copyData} aria-live="polite">{copy === 'Copied' ? <Check/> : <Copy/>}{copy}</button>
      </div>
    </section>
  </article>;
}
