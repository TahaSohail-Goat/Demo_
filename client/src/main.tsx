import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import '@fontsource-variable/dm-sans/index.css';
import '@fontsource-variable/sora/index.css';
import './styles/base.css';
import './styles/board.css';
import './styles/panel.css';
import './styles/dialogs.css';
import { AssignDialog } from './assign/AssignDialog.tsx';
import { BoardPage } from './board/BoardPage.tsx';
import { CardGuide } from './board/CardGuide.tsx';
import { ClinicPanel } from './clinic/ClinicPanel.tsx';
import { Composer } from './compose/Composer.tsx';
import { AddClinicsDialog } from './import/AddClinicsDialog.tsx';
import { OptInPage } from './public/OptInPage.tsx';
import { SignPage } from './public/SignPage.tsx';
import { ToastProvider } from './ui/ToastProvider.tsx';

const client = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<BoardPage />}>
              <Route index element={null} />
              <Route path="clinics/:id" element={<ClinicPanel />} />
              <Route path="clinics/:id/compose/:channel" element={<Composer />} />
              <Route path="clinics/:id/assign/:role" element={<AssignDialog />} />
              <Route path="add" element={<AddClinicsDialog mode="one" />} />
              <Route path="add/bulk" element={<AddClinicsDialog mode="bulk" />} />
              <Route path="guide" element={<CardGuide />} />
            </Route>
            <Route path="sign/:token" element={<SignPage />} />
            <Route path="opt-in/:token" element={<OptInPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
