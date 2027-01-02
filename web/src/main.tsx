import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, boot } from '@/app';
import './index.css';

const initial = await boot();
createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App initial={initial} />
  </StrictMode>,
);
