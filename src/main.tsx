import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { ThemeApplicator } from './components/ui/ThemeApplicator';
import './index.css';
import { store } from './store';

createRoot(document.getElementById('root')!).render(
  <Provider store={store}>
    <BrowserRouter>
      <ThemeApplicator />
      <App />
    </BrowserRouter>
  </Provider>,
);
