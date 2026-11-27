import { defineConfig } from 'vite'
import { pulseLensApiPlugin } from './server/apiPlugin.ts'

export default defineConfig({
  plugins: [pulseLensApiPlugin()],
  server: {
    port: 5173,
    host: true,
  },
})
