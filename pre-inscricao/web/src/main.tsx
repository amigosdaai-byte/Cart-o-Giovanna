import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import './styles.css';
import PublicForm from './PublicForm';
import Privacy from './Privacy';
import AdminApp from './admin/AdminApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<PublicForm />} />
        <Route path="/privacidade" element={<Privacy />} />
        <Route path="/admin/*" element={<AdminApp />} />
        <Route path="*" element={<PublicForm />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
