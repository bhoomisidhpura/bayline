import { Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/context';
import { Layout } from './components/Layout';
import { ComingSoon } from './pages/ComingSoon';
import { CycleCounts } from './pages/CycleCounts';
import { Dashboard } from './pages/Dashboard';
import { Inventory } from './pages/Inventory';
import { Items } from './pages/Items';
import { Locations } from './pages/Locations';
import { Login } from './pages/Login';
import { Orders } from './pages/Orders';
import { Packing } from './pages/Packing';
import { Picking } from './pages/Picking';
import { Putaway } from './pages/Putaway';
import { Receiving } from './pages/Receiving';
import { Shipping } from './pages/Shipping';
import { navGroups } from './nav';

const screens: { path: string; element: JSX.Element }[] = [
  { path: '/inventory', element: <Inventory /> },
  { path: '/receiving', element: <Receiving /> },
  { path: '/putaway', element: <Putaway /> },
  { path: '/orders', element: <Orders /> },
  { path: '/picking', element: <Picking /> },
  { path: '/packing', element: <Packing /> },
  { path: '/shipping', element: <Shipping /> },
  { path: '/cycle-counts', element: <CycleCounts /> },
  { path: '/config/warehouse', element: <Locations /> },
  { path: '/config/items', element: <Items /> },
];

export default function App() {
  const { user, loading } = useAuth();

  if (loading) return <div className="boot">Loading…</div>;
  if (!user) return <Login />;

  const built = new Set(['/', ...screens.map((s) => s.path)]);
  const upcoming = navGroups.flatMap((g) => g.items).filter((i) => !built.has(i.path));

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        {screens.map((s) => (
          <Route key={s.path} path={s.path} element={s.element} />
        ))}
        {upcoming.map((i) => (
          <Route key={i.path} path={i.path} element={<ComingSoon title={i.label} />} />
        ))}
      </Route>
    </Routes>
  );
}
