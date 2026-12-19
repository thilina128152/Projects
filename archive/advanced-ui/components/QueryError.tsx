export function QueryError({ retry, message = 'Could not load this page.' }: { retry: () => unknown; message?: string }) {
  return <div className="card space-y-3 p-6" role="alert"><p className="text-danger">{message} Check your connection and try again.</p><button className="btn-outline" onClick={() => retry()}>Try again</button></div>;
}
