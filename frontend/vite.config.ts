import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // The assignment specifies NEXT_PUBLIC_* variable names. Vite only exposes
  // VITE_* to client code by default, so we widen the prefix list rather than
  // renaming the variables. Both prefixes are public by definition — never put
  // a secret behind either one.
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
  server: { port: 5173 },
});
