/**
 * DevPanel — floating dev toolbar, bottom-right corner.
 * Vite tree-shakes this entire file from production builds because it is
 * only imported inside `import.meta.env.DEV && <DevPanel />` in App.jsx.
 *
 * NOT for production. Never import this outside the DEV guard.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { API_BASE_URL } from '../utils/apiConfig';
import { useAuth } from '../utils/authHelpers';

const ROLES = [
  { label: 'User',   value: 'patient', path: '/dashboard' },
  { label: 'Doctor', value: 'doctor',  path: '/doctor'    },
  { label: 'Admin',  value: 'admin',   path: '/admin'     },
];

const styles = {
  wrapper: {
    position: 'fixed',
    bottom: 16,
    right: 16,
    zIndex: 99999,
    fontFamily: 'monospace',
    fontSize: 12,
  },
  toggle: {
    background: '#1a1a2e',
    color: '#f0a500',
    border: '1px solid #f0a500',
    borderRadius: 6,
    padding: '4px 10px',
    cursor: 'pointer',
    fontWeight: 700,
    letterSpacing: 1,
  },
  panel: {
    marginBottom: 6,
    background: 'rgba(26,26,46,0.97)',
    border: '1px dashed #f0a500',
    borderRadius: 10,
    padding: '10px 12px',
    minWidth: 160,
    boxShadow: '0 4px 24px rgba(0,0,0,0.5)',
  },
  title: {
    color: '#f0a500',
    fontWeight: 700,
    marginBottom: 8,
    fontSize: 11,
    letterSpacing: 1,
  },
  btnRow: {
    display: 'flex',
    gap: 6,
    marginBottom: 6,
  },
  btn: (disabled) => ({
    flex: 1,
    padding: '5px 0',
    borderRadius: 6,
    border: '1px solid #f0a500',
    background: disabled ? '#333' : '#2a2a4e',
    color: disabled ? '#888' : '#f0d080',
    cursor: disabled ? 'not-allowed' : 'pointer',
    fontWeight: 600,
    fontSize: 11,
    transition: 'background 0.15s',
  }),
  logoutBtn: (disabled) => ({
    width: '100%',
    padding: '4px 0',
    borderRadius: 6,
    border: '1px solid #c0392b',
    background: disabled ? '#333' : '#3b1010',
    color: disabled ? '#888' : '#ff6b6b',
    cursor: disabled ? 'not-allowed' : 'pointer',
    fontWeight: 600,
    fontSize: 11,
  }),
  error: {
    color: '#ff6b6b',
    marginTop: 4,
    fontSize: 10,
  },
};

export default function DevPanel() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const auth = useAuth();

  const handleDevLogin = async (role, path) => {
    if (loading) return;
    setError('');
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/dev-login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, accessKey: import.meta.env.VITE_DEV_ACCESS_KEY }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || 'Dev login failed');
        return;
      }
      auth.setAuthData(data.token, data.user);
      // Yield one microtask tick so the auth-changed event reaches
      // ProtectedRoute before navigate() triggers its render.
      await Promise.resolve();
      navigate(path);
    } catch (err) {
      setError('Dev login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    if (loading) return;
    setError('');
    setLoading(true);
    try {
      await fetch(`${API_BASE_URL}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
      auth.setAuthData(null, null);
      await Promise.resolve();
      navigate('/login');
    } catch (err) {
      setError('Logout failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.wrapper}>
      {open && (
        <div style={styles.panel}>
          <div style={styles.title}>⚡ DEV PANEL</div>
          <div style={styles.btnRow}>
            {ROLES.map(({ label, value, path }) => (
              <button
                key={value}
                disabled={loading}
                onClick={() => handleDevLogin(value, path)}
                style={styles.btn(loading)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            disabled={loading}
            onClick={handleLogout}
            style={styles.logoutBtn(loading)}
          >
            {loading ? '…' : 'Logout'}
          </button>
          {error && <div style={styles.error}>{error}</div>}
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button style={styles.toggle} onClick={() => setOpen((o) => !o)}>
          {open ? '✕ DEV' : '⚡ DEV'}
        </button>
      </div>
    </div>
  );
}
