// Accusing a real photo is the worse mistake, so "AI" needs a higher score than "photo".
export const isUnsure = ({ prediction, confidence }) => confidence < (prediction.toLowerCase() === 'real' ? .55 : .7);

// Render the same scores on screen and in the downloadable result.
export function describeResult({ prediction, confidence }) {
  const photo = prediction.toLowerCase() === 'real';
  const percent = Math.round(confidence * 1000) / 10;
  const photoScore = photo ? percent : +(100 - percent).toFixed(1);
  const aiScore = +(100 - photoScore).toFixed(1);
  const headline = isUnsure({ prediction, confidence }) ? 'Not sure' : photo ? 'Likely a photo' : 'Likely AI-generated';
  return { photoScore, aiScore, headline };
}

export async function saveCard(result, preview, sample) {
  const { photoScore, aiScore, headline } = describeResult(result);
  const logo = new Image();
  const original = new Image();
  logo.src = '/eyes.svg';
  original.src = preview;
  await Promise.all([logo.decode(), original.decode(), document.fonts.ready]);

  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 700;
  const ctx = canvas.getContext('2d');
  const ink = '#17161b';
  function box(x, y, w, h, r, fill, border = 0) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (border) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = border;
      ctx.stroke();
    }
  }
  function print(text, x, y, size, display = false, align = 'left') {
    ctx.fillStyle = ink;
    ctx.font = display ? `800 ${size}px "Bricolage Grotesque Variable", sans-serif` :
      `600 ${size}px "DM Sans Variable", sans-serif`;
    ctx.textAlign = align;
    ctx.fillText(text, x, y, 552);
  }

  box(0, 0, 1200, 700, 0, '#e3dcff');
  ctx.drawImage(logo, 58, 42, 79, 64);
  print('The Eyes', 150, 91, 47, true);
  print('AI image detector', 1140, 85, 28, false, 'right');
  box(70, 152, 1080, 490, 28, ink);
  box(60, 142, 1080, 490, 28, '#fff', 4);
  ctx.save();
  box(96, 178, 418, 418, 14, ink);
  ctx.clip();
  const scale = 418 / Math.max(original.naturalWidth, original.naturalHeight);
  const width = original.naturalWidth * scale;
  const height = original.naturalHeight * scale;
  ctx.drawImage(original, 305 - width / 2, 387 - height / 2, width, height);
  ctx.restore();
  print(headline, 552, 285, 58, true);
  print(`Photo ${photoScore}%`, 552, 365, 30);
  print(`AI ${aiScore}%`, 1104, 365, 30, false, 'right');
  ctx.save();
  box(552, 387, 552, 32, 16, '#b8a4ff', 5);
  ctx.clip();
  box(552, 387, 5.52 * photoScore, 32, 0, '#ffdc44');
  ctx.restore();
  print('Model estimate only. Edits and compression', 552, 487, 24);
  print('can change the result.', 552, 520, 24);
  if (sample) print(`Sample label · ${sample}`, 552, 578, 24, true);

  const link = document.createElement('a');
  link.download = 'the-eyes-result.png';
  link.href = canvas.toDataURL('image/png');
  link.click();
}
