import { useEffect, useState } from 'react';
import { API } from '../scans';

const percent = value => (100 * value).toFixed(1) + '%';

export default function ModelLab() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [name, setName] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(API + '/benchmark', { signal: controller.signal })
      .then(r => { if (!r.ok) throw new Error(r.status === 404 ? 'No test scores are published for the running model.' : ''); return r.json(); })
      .then(setData)
      .catch(e => { if (!controller.signal.aborted) setError(e instanceof TypeError || !e.message ? 'Couldn’t reach the detector. Try again later.' : e.message); });
    return () => controller.abort();
  }, []);

  const tests = data?.tests ?? [];
  const test = tests.find(t => t.name === name) ?? tests[0];
  const m = test?.scores;
  return <article className="lab">
    <h1>Model lab</h1>
    <p className="intro">How the detector scored on labeled images it didn’t train on.</p>
    {error ? <p role="alert" className="connection">{error}</p> : !test ? <p role="status">Loading test scores…</p> :
    <div className="details">
      <div className="views" role="group" aria-label="Test set">
        {tests.map(t => <button key={t.name} aria-pressed={t === test} onClick={() => setName(t.name)}>{t.name}</button>)}
      </div>
      <p>{test.description}</p>
      <dl className="measurements">
        <div><dt>Accuracy</dt><dd><strong>{percent(m.accuracy)}</strong><small>Of {m.count.toLocaleString()} images.</small></dd></div>
        <div><dt>AI images caught</dt><dd><strong>{percent(m.ai_recall)}</strong><small>{m.ai_missed} missed.</small></dd></div>
        <div><dt>Photos flagged as AI</dt><dd><strong>{percent(m.real_false_positive_rate)}</strong><small>{m.real_flagged} false alarms.</small></dd></div>
        <div><dt>ROC AUC</dt><dd><strong>{m.auc.toFixed(3)}</strong><small>1 is perfect. 0.5 is guessing.</small></dd></div>
      </dl>
      <h2>Where it goes wrong</h2>
      <table className="matrix">
        <thead><tr><td/><th scope="col">Called photo</th><th scope="col">Called AI</th></tr></thead>
        <tbody>
          <tr><th scope="row">Real photos</th><td className="right">{m.real_correct}</td><td>{m.real_flagged}</td></tr>
          <tr><th scope="row">AI images</th><td>{m.ai_missed}</td><td className="right">{m.ai_correct}</td></tr>
        </tbody>
      </table>
      <p>These tests count any AI score of 50% or more as AI. The app waits for 70% before it says so.</p>
      <p>These scores describe these test sets. New AI generators and heavily edited images can score lower.</p>
    </div>}
  </article>;
}
