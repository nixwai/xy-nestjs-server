import { readFileSync, readdirSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import ts from 'typescript';

const root = resolve('src');

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(path) : path.endsWith('.ts') ? [path] : [];
  });
}

function imports(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  return source.statements.flatMap(node =>
    ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) ? [node.moduleSpecifier.text] : []
  );
}

function target(file: string, specifier: string): string {
  return specifier.startsWith('#/') ? resolve(root, specifier.slice(2)) : resolve(dirname(file), specifier);
}

describe('文章与分类的领域依赖契约', () => {
  it('分类持久化不访问文章内容实体，内容持久化也不访问分类实体', () => {
    for (const [own, other] of [
      ['article', 'article-category'],
      ['article-category', 'article']
    ]) {
      const files = sourceFiles(resolve(root, 'modules', own, 'repositories'));
      for (const file of files) {
        for (const specifier of imports(file)) {
          if (!specifier.startsWith('.') && !specifier.startsWith('#/')) continue;
          expect(relative(resolve(root, 'modules', other), target(file, specifier)).startsWith('..')).toBe(true);
        }
      }
    }
  });

  it('领域间协作只引用对方模块、服务与公开子目录，不透传实体或私有仓储', () => {
    const directory = resolve(root, 'modules');
    for (const own of ['article', 'article-category']) {
      for (const file of sourceFiles(resolve(directory, own))) {
        for (const specifier of imports(file)) {
          if (!specifier.startsWith('.') && !specifier.startsWith('#/modules/')) continue;
          const absolute = target(file, specifier);
          const destination = relative(directory, absolute).replaceAll('\\', '/');
          if (destination.startsWith('../') || destination.startsWith(`${own}/`)) continue;
          expect(destination).not.toMatch(/\/(?:entities|repositories)\//);
          expect(destination).toMatch(
            /(?:\.(?:module|service)|\/(?:constants|decorators|dto|errors|types|utils)\/[\w.-]+)\.js$/
          );
        }
      }
    }
  });

  it('应用HTTP配置不反向依赖文章领域，仓储输入类型有具名归属', () => {
    expect(imports(resolve(root, 'bootstrap.ts')).some(value => value.includes('modules/article/'))).toBe(false);
    for (const feature of ['article', 'article-category']) {
      const file = resolve(root, 'modules', feature, 'repositories', `${feature}-repository.port.ts`);
      const source = readFileSync(file, 'utf8');
      expect(source).not.toMatch(/\b(?:Pick|Omit|Partial)\s*</);
      expect(source).not.toMatch(/\b(?:class|function)\s/);
    }
  });
});
