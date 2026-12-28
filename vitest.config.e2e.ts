import { defineConfig } from 'vitest/config';

/** 配置端到端测试的 Vitest 运行参数。 */
export default defineConfig({
  resolve: {
    conditions: ['development'],
  },
  test: {
    globals: true,
    root: './',
    include: ['test/e2e/**/*.e2e-spec.ts'],
    setupFiles: ['./test/setup.ts'],
    environment: 'node',
    fileParallelism: false,
  },
});
