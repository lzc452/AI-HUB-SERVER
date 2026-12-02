import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    include: ["test/**/*.ts"],
    exclude: [
      "test/reset-database.ts",
      "test/input-validation.e2e-spec.ts",
      "test/portal-list-validation.e2e-spec.ts",
    ],
    // 真实 e2e 各自启动隔离 testcontainer，需串行执行，
    // 避免各文件并发 runMigrations / 种子数据互相冲突。
    fileParallelism: false,
    // 真库套件需各自启动隔离 testcontainer，容器冷启动可能超过默认 10s hook。
    hookTimeout: 60_000,
    testTimeout: 60_000,
  },
});
