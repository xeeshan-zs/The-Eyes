<div align="center">

# 👁️ THE EYES
### Forensic 2D FFT Frequency Fingerprint Classifier for AI-Generated Images

[![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React_18-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Scikit-Learn](https://img.shields.io/badge/scikit--learn-F7931E?style=for-the-badge&logo=scikit-learn&logoColor=white)](https://scikit-learn.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](https://opensource.org/licenses/MIT)

<p align="center">
  <b>An image detector that estimates whether a picture is AI-generated using a trained spectral and texture classifier on the backend.</b>
</p>

</div>

---

## 🔬 Scientific Core: How It Works

The local classifier measures directional frequency energy, block cosine coefficients and neighboring pixel differences at two image sizes. It learns which combinations occur in labeled training images. Photos and generated images can share these patterns, and resizing or recompression can change the score.

```
                        ┌──────────────────────────────┐
                        │   Spatial RGB Input Image    │
                        └──────────────┬───────────────┘
                                       │
                                       ▼
                 ┌───────────────────────────────────────────┐
                 │    2D Fast Fourier Transform (FFT-2D)     │
                 │      F(u,v) = ∬ f(x,y) e^{-j2π(ux+vy)}    │
                 └─────────────────────┬─────────────────────┘
                                       │
                                       ▼
                 ┌───────────────────────────────────────────┐
                 │     Centered Log-Magnitude Spectrum       │
                 │         S(u,v) = log(1 + |F(u,v)|)        │
                 └─────────────────────┬─────────────────────┘
                                       │
                    ┌──────────────────┴──────────────────┐
                    ▼                                     ▼
     ┌─────────────────────────────┐       ┌─────────────────────────────┐
     │   Directional FFT, block    │       │   Inferno Visual Spectrum   │
     │   DCT and pixel texture     │       │    PNG Data URI Generator   │
     └──────────────┬──────────────┘       └─────────────────────────────┘
                    │
                    ▼
     ┌─────────────────────────────┐
     │  Scikit-Learn Classifier    │
     │   Spectral + Texture Model  │
     └──────────────┬──────────────┘
                    │
                    ▼
     ┌─────────────────────────────┐
     │   Forensic Classification   │
     │   AUTHENTIC  vs.  SYNTHETIC │
     └─────────────────────────────┘
```

1. **2D Continuous Fourier Transform**: The grayscale spatial representation $f(x, y)$ is transformed into the frequency plane $F(u, v)$ with the zero-frequency DC component shifted to the center.
2. **Log-Magnitude Spectrum**: Computes $S(u, v) = \log(1 + |F(u, v)|)$ and maps it to a normalized dynamic range with an `inferno` colormap.
3. **1D Azimuthal Radial Integration**: Averages circular frequency bands from radius $r=0$ (DC component) to $r=r_{\max}$ (Nyquist frequency $\pi$), generating a 1D spectral energy profile.
4. **Local classification** uses 474 measurements from resized pixels, plus 915 native-scale measurements when a 256 by 256 patch fits and does not cover the entire image. The radial plot provides a visual diagnostic alongside the classifier score.

---

## Using The Eyes

Open the [live detector](https://z-eyes.web.app/) and choose an image, drop a file, or paste one from the clipboard. The result shows the classifier score alongside the Fourier spectrum, radial profile, and texture diagnostics. **Test again** analyzes the same file. **New image** opens the file picker. The eye logo returns to the upload screen.

The five sample thumbnails use original files from the [public scene test split](https://huggingface.co/datasets/julienlucas/midjourney-dalle-sd-dataset) at revision `800a266`. The waterfall and neon portrait are labeled photographs. The cat, sailing ship and car are labeled AI-generated. Choosing a sample runs the same upload and prediction flow as a personal image. The interface shows the dataset label separately.

**Save result** creates a PNG in your browser with the original image and scores. The interface says **Likely AI-generated** at an AI score of 70% or more, **Likely a photo** at a photo score of 55% or more, and **Not sure** in between. Both scores remain visible and the backend’s binary cutoff stays at 50%.

Raising the AI bar from 55% to 70% cut real photos labeled AI from 10.2% to 6.6% of 500 scene photos and from 20.7% to 11.3% of 300 BSDS300 photos. AI images labeled AI fell from 86.6% to 77.4% of 500. The bar was chosen on these same images. BSDS300 includes 200 of its training photos, which this detector never trained on.

Files over 1.5 MB are resized to 1600 pixels as JPEG quality 90 before upload. On the 271 scene test images wider or taller than that, this moved real photos flagged from 8.6% to 9.1% and AI images caught from 85.9% to 83.5% at the 50% cutoff.

### Batch scans and history

- **Batch scan** checks up to 12 images in a queue. **My scans** lists the results, compares two side by side and exports a CSV.
- Scans stay in the open tab. **Save** keeps one in this browser's IndexedDB storage, including the image.
- **Test compressed copies** on a result scores two JPEG exports of the image (`POST /stability`). These copies are never sent to Sightengine.
- **Challenge** asks visitors to label the five samples before the detector does.
- **Model lab** shows held-out test scores for the running weights (`GET /benchmark`).

### Install the web app

Choose **Install app** in the header or the download icon on mobile. Browsers that support an install prompt show their confirmation dialog. On iPhone or iPad, open the site in Safari and use **Share → Add to Home Screen**.

The installed app opens in its own window. Image analysis requires a connection to the Render backend. When an installed app launches offline, it offers a retry link.

## 📁 Repository Structure

```
the eyes/
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py                 # FastAPI backend, CORS, /predict endpoint
│   │   ├── feature_extractor.py    # extract_fingerprint, FFT spectrum & diagnostics
│   │   ├── image_features.py       # Spectral and texture features shared with training
│   │   └── sightengine_service.py  # Sightengine GenAI API client
│   ├── .env.example                # Sample environment variables
│   ├── requirements.txt            # Python dependencies
│   └── model.pkl                   # (Optional location for trained model)
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── Header.jsx                # Navigation, theme and install controls
│   │   │   ├── Dropzone.jsx              # Drag-and-drop / paste image zone
│   │   │   ├── SamplePresets.jsx         # Labeled examples for visitor uploads
│   │   │   ├── VerdictBadge.jsx          # Model scores and optional sample label
│   │   │   ├── ForensicMetrics.jsx       # Diagnostic numerical readouts
│   │   │   ├── RadialProfileChart.jsx    # 1D Azimuthal radial decay chart
│   │   │   ├── ImageComparisonSlider.jsx # Interactive split wiper slider
│   │   │   ├── InstallInvite.jsx         # Browser installation prompt and guidance
│   │   │   └── ResultDashboard.jsx       # Unified multi-mode workspace
│   │   ├── App.jsx                       # Application state & routing
│   │   ├── main.jsx                      # React entrypoint
│   │   └── index.css                     # Tailwind CSS & animations
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   ├── tailwind.config.js
│   └── postcss.config.js
│
├── ai_detector_svm.pkl             # Fallback copy of the local classifier
├── .gitignore
└── README.md
```

---

## 🚀 Quick Start Guide

### Prerequisites
- **Python 3.11+**
- **Node.js 18+** & **npm**

---

### 1. Backend Setup

```bash
# Navigate to the backend directory
cd backend

# Create and activate a virtual environment
python -m venv venv

# On Windows PowerShell:
.\venv\Scripts\Activate.ps1
# On macOS / Linux:
# source venv/bin/activate

# Install Python requirements
pip install -r requirements.txt

# (Optional) Setup Sightengine API credentials
cp .env.example .env

# Start the FastAPI development server
uvicorn app.main:app --reload --port 8000
```

- Backend API: `http://localhost:8000`
- API Health Status: `http://localhost:8000/health`
- Interactive OpenAPI Docs: `http://localhost:8000/docs`

---

### 2. Frontend Setup

In a separate terminal:

```bash
# Navigate to frontend directory
cd frontend

# Install dependencies
npm install

# Start Vite dev server
npm run dev
```

Open your browser at **`http://localhost:5173`**.

---

## Training and evaluating the local classifier

### Current detector (native-detail-v3)

The app uses the v2 detector when either side is below 256 pixels or the image is exactly 256 by 256. For larger inputs it extracts a central patch aligned to 8-pixel blocks without resizing. Separate gradient-boosted and neural classifiers for each data source measure fine texture and color. Logistic regression combines those four scores with the v2 score. The new neural classifiers used a fixed 12-epoch budget and reached that limit before convergence. The detail stage used 19,632 portrait and 4,515 scene originals from the existing training splits, plus 12,068 recompressed views. Logistic regression used 1,974 portrait and 482 scene validation images.

| Matched evaluation | v2 | v3 |
| --- | ---: | ---: |
| Original portraits (4,000) | 71.90% | 71.90% |
| Original public scenes (1,000) | 83.90% | 87.50% |
| All originals (5,000) | 74.30% | 75.02% |
| Scenes recompressed at JPEG quality 70 | 83.80% | 86.40% |
| Scenes at half size | 83.60% | 85.50% |
| Scenes converted to 256 by 256 JPEG | 70.00% | 70.00% |

[Paired scores and hashes](training/detail-results.json) use fresh feature extraction for both checkpoints. This produced one fewer correct v2 scene verdict than the historical run below. On the separate 100 real BSDS300 photos the number flagged fell from 34 to 24. These benchmarks informed the choice to retain v2 for small images. They are regression checks, and performance on new high-resolution AI portraits remains uncertain. The upload service chooses the detector with `select_detector` before extracting its features. Calling the raw stack on every size bypasses that selection.

After preparing the v2 candidate below, train to a separate file and compare before replacing both application checkpoints.

```sh
python -m training.train_detail --base data-set/candidate.pkl --output data-set/detail-routed.pkl --workers 2
python -m training.evaluate --previous data-set/candidate.pkl --candidate data-set/detail-routed.pkl --with-public-scenes --photo-test data-set/BSDS300-images.tgz --output data-set/paired-check.json
```

### Portrait model (portrait-v4)

When OpenCV's frontal face detector finds a face at least 128 pixels wide, the app blends a portrait score (40%) with the v3 score (60%). The portrait score averages logistic regression, an SVM and gradient-boosted trees over the same 1,389 measurements taken from the face crop. It doesn't identify people.

Training used 1,400 portraits (CelebA-HQ photos, FLUX.1 Dev and SDXL) and 441 faces from the public scene training split, plus compressed copies. A first version trained on the portraits alone scored 96% on its own test set but dropped from 92.4% to 57.9% on scene faces. The blend weight is therefore the best one on validation that leaves scene faces no worse. That rule was added after seeing test scores for heavier blends, so treat the scores below as regression checks.

| Test images with a detected face | v3 alone | With portrait model |
| --- | ---: | ---: |
| Scene faces, original (145) | 92.4% | 92.4% |
| Scene faces, JPEG quality 78 (138) | 92.0% | 92.0% |
| Scene faces, shrunk and compressed (115) | 90.4% | 89.6% |
| Studio portraits, original (345) | 65.5% | 91.3% |
| Studio portraits, JPEG quality 78 (345) | 67.2% | 90.4% |
| Studio portraits, shrunk and compressed (338) | 71.3% | 93.8% |

All studio photos come from CelebA-HQ, so that gain may not carry over to other portrait photos. On 8 BSDS300 photos with a detected face, false alarms went from 2 to 3. Compression was simulated. No labeled set of images actually sent through WhatsApp was available. [Full scores](backend/portrait-results.json).

```sh
python -m training.fetch_portraits
python -m training.prepare_portraits
python -m training.portrait_features
python -m training.portrait_scenes
python -m training.train_portraits
python -m training.check_portraits
```

The trainer writes `portrait.pkl` and `portrait-results.json` to `data-set/modern`. Copy both to `backend` to use them. The app ignores portrait weights trained against a different `model.pkl`.

### Historical base model (spectral-texture-v2)

The base detector combines gradient-boosted trees with a neural network. Training used 94,170 portrait originals and 4,515 public scene originals, plus 49,353 edited views. It gave the portrait and scene sources 70% and 30% of the training weight respectively, balancing real and generated examples within each source. Validation selected the average of the two classifiers at a fixed AI-score cutoff of 0.5. On the same 482 public validation scenes, the portrait-only run scored 47.3% and the mixed run scored 78.4%.

| Held-out test images | Previous accuracy | Retrained accuracy | Real images flagged as AI, previous → retrained |
| --- | ---: | ---: | ---: |
| Original audit, 2,000 portraits | 53.75% | 71.60% | 574 → 323 of 1,000 |
| Another 2,000 test portraits | 54.85% | 72.20% | 563 → 317 of 1,000 |
| Publisher's 1,000 test scenes | 43.10% | 84.00% | 378 → 87 of 500 |

On 200 reference portraits, JPEG recompression changed 41 retrained verdicts (previously 64), and halving the resolution changed 60 (previously 102). Exporting every public scene at 256 × 256 JPEG quality 80 reduced the retrained accuracy to 70.1%. The retrained model flagged 34 of 100 photographs from the independent [Berkeley BSDS300 test set](https://www2.eecs.berkeley.edu/Research/Projects/CS/vision/bsds/), down from 71. These measurements cover local inference using dataset labels. See the [full comparison and weight hashes](training/results.json).

From the repository root, install `backend/requirements.txt` and place the portrait archive at `data-set/archive.zip`. To reproduce the run with additional scenes, prepare the [public scene dataset](https://huggingface.co/datasets/julienlucas/midjourney-dalle-sd-dataset) and train a candidate.

```sh
python -m pip install pyarrow
python training/fetch_public_data.py
python training/prepare_public_data.py
python train_model.py --with-public-scenes --output data-set/candidate.pkl
```

The trainer reserves the test and validation splits before sampling. It excludes exact file matches and screens for near-identical decoded images across splits using a perceptual hash and thumbnail distance. It trains on original, resized and recompressed images and selects the classifier using validation data. Run `python train_model.py` for portrait-only training. Without `--output`, the trainer writes both application weight files.

To repeat the comparison, supply the original radial model (`backend/model.pkl` at Git revision `3bb3fba`) as `--previous`. The reference cohort uses the same 2,000 images as the first audit. A second cohort samples 2,000 different test portraits. The public test split measures performance on other scenes. The optional `--photo-test data-set/BSDS300-images.tgz` argument includes the Berkeley check.

```sh
python -m training.evaluate --previous data-set/baseline-radial.pkl --candidate data-set/candidate.pkl --with-public-scenes
```

The backend reads the feature version stored in the weights. New models use the shared extractor in `backend/app/image_features.py`. Older 40-feature weights use the original radial extractor. Restart the backend after replacing the weights.

For custom features, update the shared extractor and its `FEATURE_VERSION` before retraining. The health endpoint and each local prediction include the SHA-256 of the loaded weights.

---

## 🌐 Sightengine GenAI API Setup (Optional)

To include an optional external benchmark in the API response:
1. Create a free account at [Sightengine](https://sightengine.com/).
2. In `backend/.env`, set:
   ```env
   SIGHTENGINE_API_USER=your_user_id
   SIGHTENGINE_API_SECRET=your_secret_key
   ```
3. Restart the backend server. When configured, the backend sends the uploaded image to Sightengine and returns its benchmark separately from the detector verdict.

---

## 📜 License

This project is open-source and available under the [MIT License](LICENSE).
