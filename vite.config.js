import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  // 这里的 base 必须是你在 GitHub 上的仓库名！非常重要！
  base: '/fisheye-visualizer/', 
})