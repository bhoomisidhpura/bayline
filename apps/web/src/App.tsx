import { Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/context';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { Inventory } from './pages/Inventory';
import { Items } from './pages/Items';
import { Locations } from './pages/Locations';
import { Login } from './pages/Login';
import { ComingSoon } from './pages/ComingSoon';
import { navGroups } from './nav';

const built = ['/', '/inventory', '/config/warehouse', '/config/items'];

export default function App() {
  const { user, loading } = useAuth();

  if (loading) return <div className="boot">Loading…</div>;
  if (!user) return <Login />;

  const items = navGroups.flatMap((g) => g.items).filter((i) => !built.includes(i.path));

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="/inventory" element={<Inventory />} />
        <Route path="/config/warehouse" element={<Locations />} />
        <Route path="/config/items" element={<Items />} />
        {items.map((i) => (
          <Route key={i.path} path={i.path} element={<ComingSoon title={i.label} />} />
        ))}
      </Route>
    </Routes>
  );
}