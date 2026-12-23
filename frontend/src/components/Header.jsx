import { CircleHelp, Moon, Sun, ScanLine, Layers, BarChart3, Gamepad2 } from 'lucide-react';
import InstallInvite from './InstallInvite';

export default function Header({ theme, onToggleTheme, view, go, count }) {
  const next = theme === 'dark' ? 'light' : 'dark';
  return <header className="site-header">
    <nav className="wrap" aria-label="Main">
      <button className="brand" aria-label="The Eyes home" onClick={() => go('home')}>
        <img src="/eyes.svg" alt="" width="51" height="42"/>The Eyes
      </button>
      <div className="routes">
        {[['home', 'Detector', ScanLine], ['scans', 'My scans', Layers], ['quiz','Challenge',Gamepad2], ['lab', 'Model lab', BarChart3]].map(([route,label,Icon]) =>
          <button key={route} aria-current={(view === route || (view === 'result' && route === 'scans')) ? 'page' : undefined}
            onClick={() => go(route)}><Icon/>{label}{route === 'scans' && count > 0 && <b>{count}</b>}</button>)}
      </div>
      <button className="icon-button help" onClick={() => go('about')} aria-label="How it works" title="How it works"><CircleHelp/></button>
      <button className="mode icon-button" aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`} onClick={onToggleTheme}>
        {theme === 'dark' ? <Sun/> : <Moon/>}
      </button>
      <InstallInvite/>
    </nav>
  </header>;
}
