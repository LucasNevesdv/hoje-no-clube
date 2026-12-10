import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  envDir: false,
  define: {
    "import.meta.env.VITE_API_BASE_URL": JSON.stringify(
      process.env.VITE_API_BASE_URL ?? "http://127.0.0.1:3000"
    )
  },
  plugins: [react()],
  server: {
    strictPort: true
  }
});
