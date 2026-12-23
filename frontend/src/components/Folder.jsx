import { useEffect, useRef } from 'react';

// A pair of moving pupils on the front tab of the drop target.
export default function Folder() {
  const eyes = useRef(null);
  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const target = eyes.current;
    function follow(event) {
      if (reduce.matches || event.pointerType === 'touch') return;
      const box = target.getBoundingClientRect();
      const dx = event.clientX - (box.left + box.width / 2);
      const dy = event.clientY - (box.top + box.height / 2);
      const distance = Math.max(110, Math.hypot(dx, dy));
      target.style.setProperty('--look-x', 6 * dx / distance + 'px');
      target.style.setProperty('--look-y', 5 * dy / distance + 'px');
    }
    window.addEventListener('pointermove', follow);
    return () => window.removeEventListener('pointermove', follow);
  }, []);

  return <svg className="folder" aria-hidden="true" viewBox="0 0 256 143" fill="none" stroke="#16151b" strokeWidth="3.4" strokeLinejoin="round" strokeLinecap="round">
    <g className="twinkles">
      <path fill="#ffdc45" d="M28 45Q29 62 43 64Q30 66 28 82Q25 66 12 64Q26 62 28 45Z"/>
      <path fill="white" d="M211 16Q213 31 224 32Q212 34 211 47Q209 34 198 32Q209 30 211 16Z"/>
      <path d="M224 88v14m-7-7h14M66 12l7 12M46 31l14 6"/>
    </g>
    <g transform="rotate(-6 130 80)">
      <path fill="#17161a" d="M62 56Q62 47 72 47H177Q188 47 188 57V125Q188 135 178 135H72Q62 135 62 125Z"/>
      <path fill="#ffb71b" d="M58 123V48Q58 39 67 39H99Q104 39 107 44L112 51H177Q185 51 185 60V122Q185 131 176 131H67Q58 131 58 123Z"/>
      <g className="prints">
        <g transform="rotate(-9 121 65)">
          <rect width="79" height="66" x="86" y="24" rx="5" fill="#ff9780"/>
        </g>
        <g transform="rotate(18 135 68)">
          <rect width="85" height="78" x="99" y="12" rx="6" fill="white"/>
          <rect width="69" height="55" x="107" y="20" fill="#a0dafa" strokeWidth="2.6"/>
          <circle cx="158" cy="34" r="7" fill="#ffdf49" strokeWidth="2.4"/>
          <path fill="#83cd88" strokeWidth="2.6" d="M107 58L129 37L148 53L160 44L176 56V75H107Z"/>
        </g>
      </g>
      <path fill="#ffdb39" d="M58 123L48 67Q47 58 55 58H103Q108 58 112 63L117 69H184Q194 69 193 78L185 124Q184 132 176 132H68Q60 132 58 123Z"/>
      <path stroke="#fff5a8" strokeWidth="4" d="M56 68L59 85"/>
      <g ref={eyes}>
        {[105,136].map(x => <g key={x} transform={`translate(${x} 97)`}>
          <g className="blink">
            <ellipse rx="16.6" ry="22" fill="white" strokeWidth="3"/>
            <g className="pupil" stroke="none">
              <ellipse rx="8.8" ry="13.7" fill="#141317"/>
              <circle cx="3" cy="-6" r="3.2" fill="white"/>
            </g>
          </g>
        </g>)}
      </g>
    </g>
  </svg>;
}
