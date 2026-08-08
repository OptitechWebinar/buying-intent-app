import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'password' | 'magic-link'>('magic-link');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>(
    'idle'
  );
  const [errorMessage, setErrorMessage] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setStatus('sending');
    setErrorMessage('');

    if (mode === 'magic-link') {
      const { error } = await supabase.auth.signInWithOtp({ email });
      if (error) {
        setStatus('error');
        setErrorMessage(error.message);
      } else {
        setStatus('sent');
      }
      return;
    }

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      setStatus('error');
      setErrorMessage(error.message);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div className="card" style={{ width: 340 }}>
        <h2 style={{ marginTop: 0 }}>Optitech Buying-Intent Reports</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
          This tool is invite-only. Sign in with the email your admin
          registered.
        </p>

        {status === 'sent' ? (
          <p>Check your email for a sign-in link.</p>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="form-row">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </div>

            {mode === 'password' && (
              <div className="form-row">
                <label htmlFor="password">Password</label>
                <input
                  id="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />
              </div>
            )}

            {status === 'error' && (
              <p className="error-text">{errorMessage}</p>
            )}

            <button className="btn" type="submit" disabled={status === 'sending'}>
              {mode === 'magic-link' ? 'Send magic link' : 'Sign in'}
            </button>

            <button
              type="button"
              onClick={() =>
                setMode(mode === 'magic-link' ? 'password' : 'magic-link')
              }
              style={{
                display: 'block',
                marginTop: 12,
                background: 'none',
                border: 'none',
                color: 'var(--accent)',
                fontSize: 13,
                padding: 0,
              }}
            >
              {mode === 'magic-link'
                ? 'Use a password instead'
                : 'Use a magic link instead'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
