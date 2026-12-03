import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// GitHub Pages 주소가 https://<계정>.github.io/muscle-rag/ 라서 배포 빌드는 base를 맞춘다.
export default defineConfig(({ command }) => ({
  base: command === "build" ? "/muscle-rag/" : "/",
  plugins: [react(), tailwindcss()],
  worker: { format: "es" },
}));
