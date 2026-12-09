import {defineConfig} from 'vite';

// Exile Desk's UI. The dev server must not watch the Rust build output (src-tauri/target: cargo
// rewrites build-script executables while `tauri dev` compiles, and Windows answers the watcher
// with EBUSY, which killed Vite) or ExileDesk Trade's own tree (trade/: a separate Electron app
// with its own node_modules and builds).
export default defineConfig({
  server: {
    watch: {ignored: ['**/src-tauri/**', '**/trade/**', '**/market-data/**']},
  },
  optimizeDeps: {entries: ['index.html']},
});
