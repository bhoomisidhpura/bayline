import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { Locations } from './pages/Locations';
import { ComingSoon } from './pages/ComingSoon';
import { navGroups } from './nav';

const built = ['/', '/config/warehouse'];

export default function App() {
  const items = navGroups.flatMap((g) => g.items).filter((i) => !built.includes(i.path));

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="/config/warehouse" element={<Locations />} />
        {items.map((i) => (
          <Route key={i.path} path={i.path} element={<ComingSoon title={i.label} />} />
        ))}
      </Route>
    </Routes>
  );
}