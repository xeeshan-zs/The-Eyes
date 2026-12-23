import { useEffect, useState, useRef } from 'react';
import { Download, X } from 'lucide-react';

export default function InstallInvite() {
  const [installed, setInstalled] = useState(() => matchMedia('(display-mode: standalone)').matches || navigator.standalone);
  const [prompt, setPrompt] = useState(null);
  const dialog = useRef(null);
  useEffect(() => {
    const save = event => { event.preventDefault(); setPrompt(event); };
    const done = () => setInstalled(true);
    window.addEventListener('beforeinstallprompt', save);
    window.addEventListener('appinstalled', done);
    return () => {
      window.removeEventListener('beforeinstallprompt', save);
      window.removeEventListener('appinstalled', done);
    };
  }, []);

  async function install() {
    if (!prompt) return dialog.current.showModal();
    setPrompt(null);
    try {
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === 'accepted') setInstalled(true);
    } catch { dialog.current?.showModal(); }
  }
  if (installed) return null;
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return <>
    <button className="install" aria-label="Install app" onClick={install}><Download/><span>Install app</span></button>
    <dialog ref={dialog} aria-labelledby="install-title" onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div>
        <button autoFocus className="icon-button" aria-label="Close" onClick={() => dialog.current.close()}><X/></button>
        <h2 id="install-title">Install The Eyes</h2>
        <p>{appleMobile ? 'In Safari, tap Share, then Add to Home Screen.' :
          'Open the browser menu and choose Install app or Add to Home Screen. If neither appears, try opening The Eyes in Chrome or Edge.'}</p>
        <p>You’ll still need an internet connection to check images.</p>
      </div>
    </dialog>
  </>;
}
