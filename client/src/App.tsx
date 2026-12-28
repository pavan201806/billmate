import { useEffect } from 'react';
import { AppRouter } from './app/router';
import { useAuthStore } from './features/auth/store/useAuthStore';

export function App() {
  const initializeAuth = useAuthStore((s) => s.initializeAuth);

  useEffect(() => {
    void initializeAuth();
  }, [initializeAuth]);

  return <AppRouter />;
}
