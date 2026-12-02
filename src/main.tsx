import {createRoot} from 'react-dom/client';
import App from './App';
import './index.css';
import { ErrorBoundary } from './components/ErrorBoundary';
import { setupInstantPlatformUpdateSync } from './utils/appVersionSync';

setupInstantPlatformUpdateSync();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary fallbackTitle="منصة أقسام رعد">
    <App />
  </ErrorBoundary>
);
