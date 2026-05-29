import { Navigate } from 'react-router-dom';

export function SetupProvidersPage() {
  return <Navigate to="/settings?tab=codex" replace />;
}
