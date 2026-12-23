import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const port = Number(env.VITE_PORT || 5010);
  const apiTarget = env.VITE_API_TARGET || "http://127.0.0.1:5011";

  return {
    plugins: [react()],
    server: {
      host: "127.0.0.1",
      port,
      strictPort: false,
      proxy: {
        "/api": {
          target: apiTarget,
          changeOrigin: false,
        },
        "/healthz": {
          target: apiTarget,
          changeOrigin: false,
        },
        "/readyz": {
          target: apiTarget,
          changeOrigin: false,
        },
      },
    },
  };
});
