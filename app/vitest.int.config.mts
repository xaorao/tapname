import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** Integration tests: they need the local copy of mainnet running (contracts/script/dev-chain.sh). */
export default defineConfig({
  resolve: {
    alias: {
      "@": here("./src"),
      "server-only": here("./test/server-only-stub.ts"),
    },
  },
  test: {
    include: ["src/**/*.int.test.ts"],
    testTimeout: 120_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    env: { DATA_DIR: "./data/test-int" },
  },
});
