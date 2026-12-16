import { defineConfig } from 'vitest/config';

/** 覆盖率模式汇总单元与HTTP测试，普通运行保留单测范围。 */
export default defineConfig(({ mode }) => ({
  resolve: {
    conditions: ['development']
  },
  test: {
    globals: true,
    root: './',
    include: mode === 'coverage' ? ['test/unit/**/*.spec.ts', 'test/e2e/**/*.e2e-spec.ts'] : ['test/unit/**/*.spec.ts'],
    setupFiles: ['./test/setup.ts'],
    environment: 'node',
    fileParallelism: mode !== 'coverage',
    coverage: {
      thresholds: {
        branches: 65,
        functions: 75,
        lines: 80,
        statements: 80
      }
    }
  }
}));
