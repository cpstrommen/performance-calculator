import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    fs: {
      // Keep Vite's default exclusions alongside private local references.
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem,key,p12,pfx,cer,der}",
        ".npmrc",
        ".yarnrc.yml",
        "**/.git/**",
        "*[Aa][Ss]5562*.[Pp][Dd][Ff]",
        "**/tmp/pdfs/**",
        "**/private-references/**",
        "**/docs/PLAN.md",
      ],
    },
  },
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
