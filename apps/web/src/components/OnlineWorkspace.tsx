import { useRef, useState, type FormEvent } from 'react';

export function OnlineWorkspace({ openOnline }: { openOnline(address: string): Promise<boolean> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');

  async function open(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (await openOnline(address.trim())) dialog.current?.close();
    else setError('Enter the full HTTPS address of your hosted Projects site.');
  }

  return <>
    <button type="button" className="text-button" onClick={() => dialog.current?.showModal()}>Open online</button>
    <dialog ref={dialog} className="project-panel online-workspace" aria-labelledby="online-workspace-title">
      <h2 id="online-workspace-title">Open an online workspace</h2>
      <p>Sign in to a hosted Projects site in your browser. Tasks on this device stay separate.</p>
      <form className="project-form" onSubmit={open}>
        <label>Hosted site address<input type="url" placeholder="https://projects.example.com"
          value={address} onChange={(event) => setAddress(event.target.value)} required /></label>
        {error && <p className="error-message" role="alert">{error}</p>}
        <div className="edit-actions">
          <button type="button" className="text-button" onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="primary-button">Open in browser</button>
        </div>
      </form>
    </dialog>
  </>;
}
