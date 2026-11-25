import { NavLink, Outlet } from 'react-router-dom';
import { ChevronDown, Search } from 'lucide-react';
import { navGroups } from '../nav';

export function Layout() {
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">B</span>
          <span className="brand-name">Bayline</span>
        </div>
        <nav>
          {navGroups.map((group) => (
            <div key={group.label}>
              <div className="nav-group-label">{group.label}</div>
              {group.items.map((item) => (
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
          ))}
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
          <div className="avatar">DU</div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}