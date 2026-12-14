import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  define: { "process.env.NEXT_PUBLIC_API_MODE": JSON.stringify("demo") },
  test: { environment: "jsdom", include: ["tests/unit/**/*.test.ts"], testTimeout: 30_000 },
});
