import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    // The 3D wheel is loaded on demand, so the dev server only discovers its
    // packages mid-session and has to re-bundle them, which can fail on Windows
    // ("504 Outdated Optimize Dep") and leave the flat wheel showing. Bundle
    // them at startup instead. Development only; production builds don't use this.
    optimizeDeps: {
      include: ['three', '@react-three/fiber', 'three/examples/jsm/environments/RoomEnvironment.js'],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
