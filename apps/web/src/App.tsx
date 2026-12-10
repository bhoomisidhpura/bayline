import type { ReactElement } from 'react';
import { Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/context';
import { Layout } from './components/Layout';
import { NoAccess } from './components/NoAccess';
import { CycleCounts } from './pages/CycleCounts';
import { Dashboard } from './pages/Dashboard';
import { Inventory } from './pages/Inventory';
import { Items } from './pages/Items';
import { Locations } from './pages/Locations';
import { Login } from './pages/Login';
import { Orders } from './pages/Orders';
import { Packing } from './pages/Packing';
import { Partners } from './pages/Partners';
import { Picking } from './pages/Picking';
import { Putaway } from './pages/Putaway';
import { ReasonCodes } from './pages/ReasonCodes';
import { Receiving } from './pages/Receiving';
import { Shipping } from './pages/Shipping';
import { Users } from './pages/Users';
import { navGroups } from './nav';

const screens: { path: string; element: ReactElement }[] = [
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
  { path: '/config/partners', element: <Partners /> },
  { path: '/config/users', element: <Users /> },
  { path: '/config/reasons', element: <ReasonCodes /> },
];

// The sidebar list is the one place that says which permission each screen needs.
const permissionOf = new Map(
  navGroups.flatMap((g) => g.items).map((i): [string, string | undefined] => [i.path, i.permission]),
);

export default function App() {
  const { user, loading, can } = useAuth();

  if (loading) return <div className="boot">Loading…</div>;
  if (!user) return <Login />;

  const allowed = (path: string) => {
    const permission = permissionOf.get(path);
    return !permission || can(permission);
  };

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        {screens.map((s) => (
          <Route key={s.path} path={s.path} element={allowed(s.path) ? s.element : <NoAccess />} />
        ))}
        <Route path="*" element={<div className="card muted">That page does not exist.</div>} />
      </Route>
    </Routes>
  );
}
