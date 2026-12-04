import '@fontsource-variable/inter';
import '@fontsource-variable/geist'; // course book, certificate and transcript
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import { applyReadingComfort } from './lib/readingComfort';
import React from 'react';
applyReadingComfort();
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { ConfirmProvider } from './components/Confirm';
import { ToastHost } from './components/Toast';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <BrowserRouter><ConfirmProvider><App /></ConfirmProvider><ToastHost /></BrowserRouter>
  </React.StrictMode>
);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
