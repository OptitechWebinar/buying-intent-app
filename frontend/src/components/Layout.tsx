import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const links = [
  { to: '/', label: 'Run a report', end: true },
  { to: '/history', label: 'Run history' },
  { to: '/accounts', label: 'Manage accounts' },
];

export default function Layout() {
  const { user, signOut } = useAuth();

  return (
    <div className="app-shell">
      <nav className="app-nav">
        <h1>Buying-Intent Reports</h1>
        {links.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.end}
            className={({ isActive }) => (isActive ? 'active' : undefined)}
          >
            {link.label}
          </NavLink>
        ))}
        <div className="signed-in-as">
          {user?.email}
          <br />
          <button
            onClick={signOut}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--accent)',
              padding: 0,
              marginTop: 4,
            }}
          >
            Sign out
          </button>
        </div>
      </nav>
      <main className="app-main">
        <Outlet />
      </main>
    </div>
  );
}
