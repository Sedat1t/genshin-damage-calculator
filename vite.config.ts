import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Relative paths so the built site works both at "/" and under a sub-path
  // like https://<user>.github.io/genshin-damage-calculator/
  base: "./",
});
