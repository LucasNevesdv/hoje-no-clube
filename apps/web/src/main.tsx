import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import '@fontsource-variable/inter';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import { AppShell } from './components/AppShell';
import { TodayPage } from './pages/TodayPage';
import { DestinationPage } from './pages/DestinationPage';
import './styles/global.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<TodayPage />} />
          <Route path=":slug" element={<DestinationPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
);
