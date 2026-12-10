import { NavLink, Outlet } from 'react-router-dom';
import { ChevronDown, LogOut, Search } from 'lucide-react';
import { useAuth } from '../auth/context';
import { navGroups } from '../nav';

export function Layout() {
  const { user, logout, can } = useAuth();
  const initials = `${user?.firstName?.[0] ?? ''}${user?.lastName?.[0] ?? ''}`.toUpperCase();

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">B</span>
          <span className="brand-name">Bayline</span>
        </div>
        <nav>
          {navGroups.map((group) => {
            const visible = group.items.filter((i) => !i.permission || can(i.permission));
            if (visible.length === 0) return null;
            return (
              <div key={group.label}>
                <div className="nav-group-label">{group.label}</div>
                {visible.map((item) => (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/'}
                    className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')}
                  >
                    <item.icon size={16} />
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="wh-switch" type="button">
            <span className="mono">WH1</span>
            <span>Main Warehouse</span>
            <ChevronDown size={14} />
          </button>
          <label className="search">
            <Search size={14} />
            <input placeholder="Search items, LPNs, locations, orders…" />
          </label>
          <div className="spacer" />
          <div className="user-chip">
            <div className="avatar" title={user?.email}>
              {initials}
            </div>
            <div className="user-meta">
              <span>
                {user?.firstName} {user?.lastName}
              </span>
              <span className="muted">{user?.roles.join(', ')}</span>
            </div>
            <button className="icon-btn" onClick={logout} aria-label="Sign out" title="Sign out">
              <LogOut size={16} />
            </button>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
