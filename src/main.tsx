import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { ThemeApplicator } from './components/ui/ThemeApplicator';
import { ToastProvider } from './components/ui/ToastContext';
import './index.css';
import { store } from './store';

createRoot(document.getElementById('root')!).render(
  <Provider store={store}>
    <BrowserRouter>
      <ToastProvider>
        <ThemeApplicator />
        <App />
      </ToastProvider>
    </BrowserRouter>
  </Provider>,
);
