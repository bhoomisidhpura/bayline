import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { ComingSoon } from './pages/ComingSoon';
import { navGroups } from './nav';

export default function App() {
  const items = navGroups.flatMap((g) => g.items).filter((i) => i.path !== '/');

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        {items.map((i) => (
          <Route key={i.path} path={i.path} element={<ComingSoon title={i.label} />} />
        ))}
      </Route>
    </Routes>
  );
}