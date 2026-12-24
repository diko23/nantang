import { defineConfig } from 'vite';

// Keep the large engine independently cacheable when the pieces or motion change.
// Only the on-demand clay renderer imports it.
export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'three', test: /[\\/]node_modules[\\/]three[\\/]/ }],
        },
      },
    },
  },
});
