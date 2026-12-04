// One error style for every page: what failed, what still works, and a way to retry
import { RotateCw } from 'lucide-react';

export default function ErrorBox({ what, error, onRetry, note, notFound }) {
  if (error?.status === 404) {
    return (
      <div className="error-box" role="alert">
        <div><b>{notFound?.text || `No ${what} with that id.`}</b>{notFound?.link && <> {notFound.link}</>}</div>
      </div>
    );
  }
  const offline = /fetch|network/i.test(error?.message || '');
  return (
    <div className="error-box" role="alert">
      <div>
        <b>Couldn't load {what}.</b>{' '}
        {offline ? 'The server could not be reached. Check your connection.' : 'The server had a problem answering.'}
        {note && <> {note}</>}
        {' '}If the site was idle, the database may be waking up, which takes about 20 seconds.
      </div>
      {onRetry && <button type="button" className="btn" onClick={() => onRetry()}><RotateCw size={14} /> Try again</button>}
    </div>
  );
}
