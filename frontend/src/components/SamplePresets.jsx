import { useEffect, useRef, useState } from 'react';

// Original images and labels from the public scene test split, documented in README.
export const samples = [
  ['waterfall', 'Mountain waterfall', 'Photograph'],
  ['neon', 'Portrait in neon light', 'Photograph'],
  ['cat', 'Black cat under an orange moon', 'AI-generated'],
  ['clouds', 'Ship beneath the clouds', 'AI-generated'],
  ['car', 'Green sports car', 'AI-generated'],
];

export default function SamplePresets({ onSelectSample }) {
  const [pending, setPending] = useState(null);
  const [error, setError] = useState(false);
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);
  async function choose(id, label) {
    const controller = request.current = new AbortController();
    setPending(id);
    setError(false);
    try {
      const response = await fetch(`/examples/${id}.jpg`, { signal: controller.signal });
      const blob = await response.blob();
      if (!response.ok || !blob.type.startsWith('image/')) throw new Error();
      if (!controller.signal.aborted) onSelectSample(new File([blob], id + '.jpg', { type: blob.type }), label);
    } catch {
      setError(true);
    } finally { setPending(null); }
  }
  return <section aria-label="Try a sample">
    <div className="samples">
      <div>Try a sample
        <svg aria-hidden="true" viewBox="0 0 58 30" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 13C16 30 36 14 25 6C16 0 12 29 54 13M44 8L55 13L48 22"/>
        </svg>
      </div>
      <div className="photos">
        {samples.map(([id, title, label]) => <button key={id} title={title} aria-label={`Analyze sample: ${title}`}
          disabled={!!pending} aria-busy={id === pending} onClick={() => choose(id, label)}>
          <img alt="" src={`/examples/${id}.jpg`}/>
        </button>)}
      </div>
    </div>
    {error && <p role="alert">Couldn’t load the sample. Check your connection and try again.</p>}
  </section>;
}
