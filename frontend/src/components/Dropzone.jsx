import { useState } from 'react';
import { Upload } from 'lucide-react';
import Folder from './Folder';

export default function Dropzone({ onFileSelected, onChoose, loading, loadingMessage, currentPreview, onCancel, batch }) {
  const [dragging, setDragging] = useState(false);
  const mac = /Mac|iPad|iPhone/.test(navigator.platform);
  return <div className="drop-shell">
    {loading ? <section className="drop loading" aria-live="polite">
      <div className="scan"><img src={currentPreview} alt="Selected image"/></div>
      <h2>{loadingMessage}</h2>
      <button className="text-link" onClick={onCancel}>Cancel</button>
    </section> :
    <div className={`drop ${dragging ? 'dragging' : ''}`} onClick={onChoose}
      onDragOver={e => { e.preventDefault(); setDragging(true); }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
      onDrop={e => { e.preventDefault(); setDragging(false); onFileSelected(Array.from(e.dataTransfer.files)); }}>
      <Folder/>
      <h2>{dragging ? 'Let go to analyze' : <>
        <span className="desktop-only">{batch ? 'Drop up to 12 images here' : 'Drop your image here'}</span>
        <span className="touch-only">{batch ? 'Choose up to 12 images' : 'Choose an image'}</span>
      </>}</h2>
      <p className="paste">{batch ? 'Review them together in My scans' : <>or paste from clipboard <kbd>{mac ? '⌘' : 'Ctrl'}</kbd> <kbd>V</kbd></>}</p>
      <p className="mobile-only">JPG, PNG, WebP and more</p>
      <button type="button" className="action primary" onClick={e => { e.stopPropagation(); onChoose(); }}><Upload/>{batch ? 'Upload images' : 'Upload image'}</button>
    </div>}
  </div>;
}
