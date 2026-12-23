import { useState } from 'react';
import { ChevronsLeftRight } from 'lucide-react';

export default function ImageComparisonSlider({ originalImage, fftImage }) {
  const [split, setSplit] = useState(50);
  return <>
    <div className="split" style={{'--split': split+'%'}}>
      <img src={fftImage} alt="Frequency spectrum"/>
      <img className="original" src={originalImage} alt="Original image"/>
      <div className="handle"><ChevronsLeftRight/></div>
      <input type="range" min="0" max="100" value={split} aria-label="Reveal original image"
        aria-valuetext={`${split}% original image`} onChange={e => setSplit(+e.target.value)}/>
    </div>
    <p>Drag the divider to compare the original on the left with its frequency spectrum on the right. The spectrum describes the whole image.</p>
  </>;
}
