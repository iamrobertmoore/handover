import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

// Placeholder shell. The product UI lands after the design research pass.
function App() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>
      <h1>Handover</h1>
      <p>Check-in and check-out inventories, read on your own device.</p>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
