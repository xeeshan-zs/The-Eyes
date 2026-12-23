import { describeResult, isUnsure } from '../resultCard';

export default function VerdictBadge({ result, sample }) {
  const { headline, photoScore, aiScore } = describeResult(result);
  return <>
    <h1 role="status">{headline}</h1>
    <div className="score">
      <div><span>Photo <b>{photoScore}%</b></span><span>AI <b>{aiScore}%</b></span></div>
      <div className="bar"><span style={{ width: photoScore + '%' }}/></div>
    </div>
    <p>{isUnsure(result) ? 'The scores aren’t strong enough for a verdict. ' : ''}This is a model estimate. Editing, resizing or compression can change the result.</p>
    {sample && <p className="truth">Sample label <strong>{sample}</strong></p>}
  </>;
}
