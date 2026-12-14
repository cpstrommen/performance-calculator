import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // One artifact works at the proxy root and a GitHub Pages project prefix.
  base: process.env.APP_BASE || "./",
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: "react", test: /node_modules/ }] },
      },
    },
  },
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
