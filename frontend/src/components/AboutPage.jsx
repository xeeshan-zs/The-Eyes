import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import Folder from './Folder';

export default function AboutPage({ onBackToDetector }) {
  return <article className="method">
    <button className="back" onClick={onBackToDetector}><ArrowLeft/>Back to detector</button>
    <div className="details">
      <Folder/>
      <h1>How it works</h1>
      <p>The Eyes compares the texture and frequency patterns in your image with patterns it learned from labeled photos and AI-generated images.</p>
      <h2>What does it look for?</h2>
      <p>The detector examines your image at 128 × 128 and 256 × 256 pixels. A fast Fourier transform (FFT) reveals repeating patterns across the image. A discrete cosine transform (DCT) measures texture in small blocks. Comparing neighboring pixels adds clues about noise and fine detail.</p>
      <h2>How does it decide?</h2>
      <p>The base detector combines decision trees through gradient boosting and averages their score with a neural network’s score. Both models use the same 474 measurements. This is called soft voting.</p>
      <p>When a 256 × 256 crop fits and covers only part of the image, the detector also examines that central crop at its original resolution. Four additional classifiers trained on portraits and scenes check 915 texture and color measurements. Logistic regression combines their scores with the base score.</p>
      <p>When the detector finds a large enough face, a portrait model also checks the texture of that area and its score is blended in. It only locates a face. It doesn’t identify anyone.</p>
      <p>The app says “Likely AI-generated” when the AI score is 70% or more, and “Likely a photo” when the photo score is 55% or more. Anything between shows “Not sure”. The bar for AI is higher because wrongly accusing a real photo is the worse mistake.</p>
      <h2>Can it be wrong?</h2>
      <p>Yes. A real photo can share patterns with generated images, especially after editing or compression. The scores describe the model’s prediction. To verify an image, check the source and look for the original file.</p>
      <h2>Where does my image go?</h2>
      <p>The app sends your image to the analysis server. Files over 1.5 MB are shrunk to 1600 pixels first, so they upload faster. If the optional Sightengine comparison is enabled, the server also sends the image there. Only The Eyes’ own models determine the verdict.</p>
      <p>Your scans stay in this tab. If you save one, the image and its result are stored in this browser until you remove them.</p>
      <p>The five samples come from a <a href="https://huggingface.co/datasets/julienlucas/midjourney-dalle-sd-dataset" target="_blank" rel="noreferrer">public test dataset</a>. You can compare the dataset label with the detector’s prediction after each scan.</p>
      <div className="exports">
        <a href="https://zeeshan-sarfraz.web.app" target="_blank" rel="noreferrer">Zeeshan Sarfraz<ArrowUpRight/></a>
        <a href="https://github.com/xeeshan-zs/The-Eyes" target="_blank" rel="noreferrer">Project on GitHub<ArrowUpRight/></a>
      </div>
    </div>
  </article>;
}
