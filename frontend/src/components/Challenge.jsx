import { useEffect, useRef, useState } from 'react';
import { ArrowRight, RotateCw } from 'lucide-react';
import { analyze } from '../scans';
import { describeResult } from '../resultCard';
import { samples } from './SamplePresets';

const shuffle = list => list.map(item => [Math.random(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);

export default function Challenge() {
  const [deck, setDeck] = useState(() => shuffle(samples));
  const [index, setIndex] = useState(0);
  const [guess, setGuess] = useState(null);
  const [machine, setMachine] = useState(null);
  const [score, setScore] = useState({ you: 0, eyes: 0, checked: 0 });
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);

  const [id, title, label] = deck[index] ?? [];

  async function answer(choice) {
    setGuess(choice);
    if (choice === label) setScore(s => ({ ...s, you: s.you + 1 }));
    const controller = request.current = new AbortController();
    setMachine('Checking…');
    try {
      const response = await fetch(`/examples/${id}.jpg`, { signal: controller.signal });
      const blob = await response.blob();
      const result = await analyze(new File([blob], id + '.jpg', { type: blob.type }), controller.signal);
      if (controller.signal.aborted) return;
      const right = (result.prediction === 'real') === (label === 'Photograph');
      const { photoScore, aiScore } = describeResult(result);
      setMachine(`${right ? 'Right' : 'Wrong'}. It scored this ${photoScore}% photo and ${aiScore}% AI.`);
      setScore(s => ({ ...s, eyes: s.eyes + right, checked: s.checked + 1 }));
    } catch {
      if (!controller.signal.aborted) setMachine('No answer. The detector couldn’t be reached.');
    }
  }
  function next() {
    request.current?.abort();
    setGuess(null);
    setMachine(null);
    setIndex(index + 1);
  }
  function restart() {
    setDeck(shuffle(samples));
    setScore({ you: 0, eyes: 0, checked: 0 });
    setIndex(0);
  }

  if (index === deck.length) return <section className="challenge details">
    <h1>You got {score.you} of {deck.length}</h1>
    <p>{score.checked ? `The Eyes got ${score.eyes} of the ${score.checked} it checked.` : 'The detector couldn’t be reached this round.'}</p>
    <button className="action primary" onClick={restart}><RotateCw/>Play again</button>
  </section>;

  return <section className="challenge">
    <h1>Can you beat The Eyes?</h1>
    <p className="intro">Image {index + 1} of {deck.length}. Is it a photo or AI-generated?</p>
    <div className="details">
      <img src={`/examples/${id}.jpg`} alt={title}/>
      {guess === null ? <div className="actions">
        <button className="action" onClick={() => answer('Photograph')}>Photo</button>
        <button className="action" onClick={() => answer('AI-generated')}>AI-generated</button>
      </div> : <div role="status">
        <h2>{guess === label ? 'You’re right' : 'Not this time'}</h2>
        <p>The dataset labels this image <strong>{label}</strong>.</p>
        <p>The Eyes: {machine}</p>
        <div className="actions"><button className="action primary" disabled={machine === 'Checking…'} onClick={next}>
          {index + 1 === deck.length ? 'See the score' : 'Next image'}<ArrowRight/></button></div>
      </div>}
    </div>
  </section>;
}
