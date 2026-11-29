import { useEffect } from 'react';
import { RouterProvider } from 'react-router';
import { router } from '@/routes';
import { LedgerProvider } from '@/state/LedgerContext';

export default function App() {
  useEffect(() => {
    document.title = 'Bol Khata — Voice-First Credit Ledger';
  }, []);

  return (
    <LedgerProvider>
      <RouterProvider router={router} />
    </LedgerProvider>
  );
}
