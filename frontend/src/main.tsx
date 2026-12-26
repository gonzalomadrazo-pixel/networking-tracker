import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';

import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import './index.css';

import { ErrorScreen } from './components/ErrorScreen';
import { cssVariablesResolver, theme } from './theme';

const root = createRoot(document.getElementById('root')!);

function render(children: React.ReactNode) {
  root.render(
    <StrictMode>
      <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} defaultColorScheme="auto">
        <Notifications position="top-right" />
        {children}
      </MantineProvider>
    </StrictMode>,
  );
}

// App and its auth client are imported dynamically so a configuration error
// thrown at module scope is caught and shown, rather than white-screening.
import('./App')
  .then(({ default: App }) => render(<App />))
  .catch((error: unknown) => {
    console.error(error);
    render(<ErrorScreen error={error instanceof Error ? error : new Error(String(error))} />);
  });
