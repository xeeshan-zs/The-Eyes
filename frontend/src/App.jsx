import React, { useState, useEffect } from 'react';
import Header from './components/Header';
import Dropzone from './components/Dropzone';
import SamplePresets from './components/SamplePresets';
import ResultDashboard from './components/ResultDashboard';
import AboutPage from './components/AboutPage';
import { AlertCircle, Github, X, ArrowUpRight, Image as ImageIcon, Layers } from 'lucide-react';

import { analyze, API as API_BASE_URL, LIMIT, library } from './scans';
import Workspace from './components/Workspace';
import ModelLab from './components/ModelLab';
import Challenge from './components/Challenge';

export default function App() {
  const [view, setView] = useState('home');
  const [scans, setScans] = useState([]);
  const [selected, select] = useState(null);
  const [batch, setBatch] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  // Theme Management (Light theme default)
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('the_eyes_theme') || 'light';
  });

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('the_eyes_theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const [loadingMessage, setLoadingMessage] = useState('Checking your image…');

  const [status, setStatus] = useState('Starting');
  const revision = React.useRef(0);
  const lastCheck = React.useRef(0);
  const retryTimer = React.useRef(null);
  const online = React.useRef(false);
  const failures = React.useRef(0);
  const report = React.useCallback(value => {
    revision.current++;
    lastCheck.current = Date.now();
    online.current = value === 'Online';
    if (online.current) failures.current = 0;
    clearTimeout(retryTimer.current);
    if (value !== 'Online' && value !== 'Offline' && navigator.onLine) {
      retryTimer.current = setTimeout(() => window.dispatchEvent(new Event('detector-recheck')), 15000);
    }
    setStatus(navigator.onLine ? value : 'Offline');
  }, []);
  useEffect(() => {
    let pending;
    async function check() {
      if (document.hidden || pending) return;
      if (!navigator.onLine) return report('Offline');
      const ticket = revision.current;
      const controller = pending = new AbortController();
      const timer = setTimeout(() => controller.abort(), 90000);
      try {
        const response = await fetch(`${API_BASE_URL}/health`, { cache: 'no-store', signal: controller.signal });
        const ready = response.ok && (await response.json()).model_loaded;
        if (ticket === revision.current) report(ready ? 'Online' : 'Unavailable');
      } catch {
        if (ticket !== revision.current) return;
        // One dropped request is common, so check again before saying the detector is down.
        if (navigator.onLine && ++failures.current < 2) retryTimer.current = setTimeout(check, 3000);
        else report(navigator.onLine ? 'Unreachable' : 'Offline');
      } finally {
        clearTimeout(timer);
        if (pending === controller) pending = null;
      }
    }
    const offline = () => { report('Offline'); pending?.abort(); pending = null; };
    const reconnect = () => { report('Starting'); check(); };
    // Any answer from the detector proves it is up, including scans on other pages.
    const answered = () => report('Online');
    // Browsers hide covered windows and check() skips them, so catch up as soon as this one is visible.
    const resume = () => { if (!online.current || Date.now() - lastCheck.current > 60000) check(); };
    check();
    window.addEventListener('offline', offline);
    window.addEventListener('online', reconnect);
    window.addEventListener('detector-answered', answered);
    window.addEventListener('detector-recheck', check);
    document.addEventListener('visibilitychange', resume);
    return () => {
      revision.current++;
      pending?.abort();
      clearTimeout(retryTimer.current);
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', reconnect);
      window.removeEventListener('detector-answered', answered);
      window.removeEventListener('detector-recheck', check);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [report]);



  const active = React.useRef(null);
  const urls = React.useRef(new Set());
  const picker = React.useRef(null);
  const current = scans.find(scan => scan.id === selected);

  const choose = () => picker.current?.click();

  function preview(file) {
    const url = URL.createObjectURL(file);
    urls.current.add(url);
    return url;
  }
  useEffect(() => {
    let ignore = false;
    const all = urls.current;
    library('all').then(stored => {
      if (ignore) return;
      const local = stored.map(item => ({...item, saved:true, url:preview(item.file)}));
      setScans(list => [...list,...local].sort((a,b) => b.time-a.time));
    }).catch(() => { if (!ignore) setError('Browser storage is unavailable. You can still scan images in this tab.'); });
    return () => {
      ignore = true;
      active.current?.abort();
      all.forEach(url => URL.revokeObjectURL(url));
      all.clear();
    };
  }, []);

  function go(page) {
    setError('');
    setView(page);
    window.scrollTo(0,0);
  }
  function patch(id, changes) {
    setScans(items => items.map(row => row.id === id ? {...row,...changes} : row));
  }
  function open(scan) {
    select(scan.id);
    go('result');
  }
  async function bookmark(scan) {
    patch(scan.id,{saving:true});
    try {
      await library(scan.saved ? 'remove' : 'save',scan);
      patch(scan.id,{saved:!scan.saved});
    } catch { setError('Couldn’t update device storage. Check available space and permissions.'); }
    finally { patch(scan.id,{saving:false}); }
  }
  async function remove(list) {
    try {
      for (const item of list) {
        if (item.saved) await library('remove',item);
        URL.revokeObjectURL(item.url);
        urls.current.delete(item.url);
        setScans(items => items.filter(row => row.id !== item.id));
      }
    } catch { setError('Couldn’t remove the saved scan. Try again.'); }
  }
  function cancel() {
    active.current?.abort();
    setScans(items => items.map(row => row.pending ? {...row, pending:false, error:'Canceled'} : row));
    active.current = null;
    setLoading(false);
    go('scans');
  }

  async function start(input, sample = null, retry = null) {
    const files = Array.isArray(input) ? input : [input];
    if (!files.length || !files[0]) return;
    if (active.current) return go('scans');
    if (files.length > LIMIT) return setError('Select up to 12 images at a time.');
    const many = files.length > 1;
    const rows = files.map(file => ({
      id:retry?.id ?? crypto.randomUUID(), file, url:retry?.url || preview(file),
      time:Date.now(), sample, pending:true, error:''
    }));
    setScans(items => [...rows,...items.filter(r => r.id !== retry?.id)]);
    select(rows[0].id);
    go(many ? 'scans' : 'loading');
    const controller = active.current = new AbortController();
    setLoading(true);
    for (const row of rows) {
      if (controller.signal.aborted) return;
      patch(row.id,{running:true});
      setLoadingMessage('Checking your image…');
      const slow = setTimeout(() => setLoadingMessage('Still checking. The detector may be starting up.'), 4000);
      try {
        const result = await analyze(row.file,controller.signal);
        if (controller.signal.aborted) return;
        patch(row.id,{result, pending:false, running:false});
        if (!many) setView(page => page === 'loading' ? 'result' : page);
      } catch (err) {
        if (controller.signal.aborted) return;
        if (/reach|timed out|unavailable/.test(err.message)) report('Unreachable');
        patch(row.id,{error:err.message,pending:false,running:false});
        if (!many) setView(page => page === 'loading' ? 'scans' : page);
      } finally { clearTimeout(slow); }
    }
    active.current = null;
    setLoading(false);
  }

  useEffect(() => {
    if (loading || !['home','scans','result'].includes(view)) return;
    function paste(e) {
      if (document.querySelector('dialog[open]') || e.target.closest?.('input,textarea')) return;
      const images = Array.from(e.clipboardData?.files ?? []).filter(f => f.type.startsWith('image/'));
      if (images.length) start(images);
    }
    window.addEventListener('paste',paste);
    return () => window.removeEventListener('paste',paste);
  }, [view,loading]);

  return <div className="app">
    <Header theme={theme} onToggleTheme={toggleTheme} view={view} go={go} count={scans.length}/>
    <input ref={picker} type="file" accept="image/*" multiple={batch || view === 'scans'} hidden onChange={event => {
      const files = Array.from(event.target.files);
      event.target.value = '';
      start(files);
    }}/>
    <main>
      {error && <div role="alert" className="error">
        <AlertCircle/><span>{error}</span>
        <button className="icon-button" aria-label="Dismiss error" onClick={() => setError('')}><X/></button>
      </div>}
      {loading && !['loading','scans'].includes(view) && <button className="running" onClick={() => go('scans')}>Scan in progress · View queue</button>}
      {view === 'about' ? <AboutPage onBackToDetector={() => go('home')}/> :
       view === 'lab' ? <ModelLab/> :
       view === 'quiz' ? <Challenge/> :
       view === 'scans' ? <Workspace scans={scans} open={open} remove={remove} bookmark={bookmark} choose={choose}
          loading={loading} cancel={cancel} retry={row => start(row.file,row.sample,row)}/> :
       view === 'result' && current?.result ?
        <ResultDashboard key={current.id} scan={current} result={current.result} originalImagePreview={current.url}
          sample={current.sample} onNewImage={choose} onTestAgain={() => start(current.file,current.sample)}
          onHome={() => go('scans')} onBookmark={() => bookmark(current)} onStability={stability => {
            patch(current.id,{stability});
            if (current.saved) library('save',{...current,stability}).catch(() => setError('Couldn’t update the saved scan.'));
          }} loading={loading}/> :
        <div className="home">
          <h1>Real or <span className="marker">AI?
            <svg viewBox="0 0 42 42" aria-hidden="true" stroke="currentColor" strokeWidth="5" strokeLinecap="round">
              <path d="M5 17L11 3M17 24L32 11M24 36L39 33"/>
            </svg>
          </span></h1>
          <p className="intro">Check if an image is a real photo or AI-generated.</p>
          {!loading && !['Starting', 'Online'].includes(status) &&
            <p className="connection" role="status">{status === 'Offline'
              ? 'You’re offline. Reconnect to analyze images.'
              : 'The detector is unavailable. We’ll keep checking the connection.'}</p>}
          <section className={batch ? 'tray multi' : 'tray'}>
            {!loading && <div className="folders" role="group" aria-label="Scan mode">
              <button aria-pressed={!batch} onClick={() => setBatch(false)}><ImageIcon/>Single image</button>
              <button aria-pressed={batch} onClick={() => setBatch(true)}><Layers/>Batch scan</button>
            </div>}
            <Dropzone onFileSelected={start} onChoose={choose} loading={loading}
              batch={batch} loadingMessage={loadingMessage} currentPreview={current?.url} onCancel={cancel}/>
          </section>
          {!loading && <SamplePresets onSelectSample={start}/>}
        </div>}
    </main>
    <footer><div className="wrap">
      <span className="status" role="status" data-status={status}>Detector {status === 'Starting' ? 'connecting' : status.toLowerCase()}</span>
      <span>Built by <a href="https://zeeshan-sarfraz.web.app" target="_blank" rel="noreferrer">Zeeshan Sarfraz</a></span>
      <button className="footer-link" onClick={() => go('about')}>How it works</button>
      <a href="https://github.com/xeeshan-zs/The-Eyes" target="_blank" rel="noreferrer"><Github/>GitHub<ArrowUpRight/></a>
    </div></footer>
  </div>;
}
