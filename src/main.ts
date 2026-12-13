import '@fontsource-variable/fraunces/wght.css';
import '@fontsource-variable/outfit/wght.css';
import './styles.css';
import { startApp } from './app.ts';

startApp();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  if (hadController) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      window.location.reload();
    });
  }
  void navigator.serviceWorker.register('./sw.js');
}
