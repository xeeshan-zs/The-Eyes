import { useState } from 'react';

export default function RadialProfileChart({ diagnostics }) {
  const { radial_profile: profile, natural_curve: reference = [] } = diagnostics;
  const [index, setIndex] = useState(Math.floor(profile.length / 2));
  const x = i => i * 800 / (profile.length - 1);
  const y = value => 214 - value * 200;
  const path = values => values.map((v,i) => (i ? 'L' : 'M') + x(i) + ' ' + y(v)).join(' ');
  function hover(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    const position = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setIndex(Math.round(position * (profile.length - 1)));
  }

  return <figure className="chart">
    <div className="key" aria-hidden="true">
      <span>Band {index + 1}</span><b>Image {profile[index].toFixed(3)}</b>
      {reference[index] != null && <span>Reference {reference[index].toFixed(3)}</span>}
    </div>
    <div className="plot">
      <svg viewBox="0 0 800 230" preserveAspectRatio="none" aria-hidden="true">
        {[0,.25,.5,.75,1].map(v => <path key={v} stroke="var(--rule)" d={`M0 ${y(v)}h800`}/>)}
        <path d={path(profile) + ' L800 214 H0 Z'} fill="var(--accent)" opacity=".38"/>
        <path d={path(reference)} fill="none" stroke="var(--muted)" strokeDasharray="8 6" strokeWidth="2.5"/>
        <path d={path(profile)} fill="none" stroke="var(--ink)" strokeWidth="3.5"/>
        <path d={`M${x(index)} 0v214`} stroke="var(--ink)" strokeDasharray="3 5"/>
      </svg>
      <span style={{left:x(index)/8+'%',top: y(profile[index])/2.3+'%'}}/>
      <input type="range" aria-label="Frequency band" min="0" max={profile.length-1} value={index}
        aria-valuetext={`Band ${index+1}, image ${profile[index]}, reference ${reference[index]}`}
        onPointerMove={e => {if (e.pointerType === 'mouse') hover(e);}}
        onChange={e => setIndex(+e.target.value)}/>
    </div>
    <figcaption><span>Low frequency</span><span>High frequency</span></figcaption>
    <p>The solid line shows the image’s relative signal strength from broad shapes to fine detail. The dashed line shows a theoretical decay curve. A gap alone can’t establish an image’s origin.</p>
  </figure>;
}
