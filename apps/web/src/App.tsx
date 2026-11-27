import { Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/context';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { Inventory } from './pages/Inventory';
import { Items } from './pages/Items';
import { Locations } from './pages/Locations';
import { Receiving } from './pages/Receiving';
import { Putaway } from './pages/Putaway';
import { Orders } from './pages/Orders';
import { Picking } from './pages/Picking';
import { Packing } from './pages/Packing';
import { Shipping } from './pages/Shipping';
import { Login } from './pages/Login';
import { ComingSoon } from './pages/ComingSoon';
import { navGroups } from './nav';

const built = ['/', '/inventory', '/config/warehouse', '/config/items', '/receiving', '/putaway', '/orders', '/picking', '/packing', '/shipping'];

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
        <Route path="/receiving" element={<Receiving />} />
        <Route path="/putaway" element={<Putaway />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/picking" element={<Picking />} />
        <Route path="/packing" element={<Packing />} />
        <Route path="/shipping" element={<Shipping />} />
        {items.map((i) => (
          <Route key={i.path} path={i.path} element={<ComingSoon title={i.label} />} />
        ))}
      </Route>
    </Routes>
  );
}