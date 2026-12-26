import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
  ],
  publicDir: 'public',
  build: {
    rollupOptions: {
      input: {
        main: './index.html',
      },
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'firebase-vendor': ['firebase/app', 'firebase/auth', 'firebase/messaging', 'firebase/analytics'],
          'motion-vendor': ['framer-motion'],
          'charts-vendor': ['recharts'],
        }
      }
    }
  }
})
