import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * The main process writes user-facing copy too: job errors the renderer
 * shows, dialog and notification text, provenance previews. It follows the
 * same rule as the app source (src/styles/ui-glyphs.test.ts): no em or en
 * dashes, no decorative glyphs, and no ASCII stand-ins for them (" - " or
 * " -- " as a dash, "..." as an ellipsis, "->" as an arrow).
 *
 * Only string literals are read, and literals passed to console.* or
 * logger.* are skipped: a developer log is not copy.
 */

const ROOTS = ['electron', 'shared'];
const GLYPH = /[\u00b7\u2022\u2014\u2013\u2212\u00d7\u2026]|[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const ASCII_STAND_IN = /\s--?\s|\.\.\.|->/;

export function findCopyGlyphs(fileName: string, source: string): string[] {
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const hits: string[] = [];

  const isLogArgument = (node: ts.Node): boolean => {
    for (let current = node.parent; current; current = current.parent) {
      if (ts.isCallExpression(current) && ts.isPropertyAccessExpression(current.expression)) {
        const receiver = current.expression.expression.getText(sourceFile);
        if (/^(console|logger|log)$/.test(receiver) || /\.logger$/.test(receiver)) return true;
      }
      if (ts.isStatement(current)) return false;
    }
    return false;
  };

  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      const text = node.text;
      if ((GLYPH.test(text) || ASCII_STAND_IN.test(text)) && !isLogArgument(node)) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
        hits.push(`${fileName}:${line + 1}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return hits;
}

function listSources(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return listSources(path);
    return path.endsWith('.ts') && !path.endsWith('.test.ts') && !path.endsWith('.d.ts') ? [path] : [];
  });
}

describe('main-process copy glyph policy', () => {
  it('finds dash and ellipsis stand-ins in copy, and ignores logs and comments', () => {
    const fixture = [
      "const a = 'Model is gated - accept the license';",
      'const b = `Invalid: ${path} -- ${detail}`;',
      "const c = 'Loading...';",
      "console.log('Starting backend...');",
      "logger.warn(`download requested - ignoring`);",
      '// a comment - with a dash',
      "const d = 'Fine sentence. Another one.';",
      "const e = 'model-id-with-hyphens';",
    ].join('\n');
    expect(findCopyGlyphs('fixture.ts', fixture)).toEqual(['fixture.ts:1', 'fixture.ts:2', 'fixture.ts:3']);
  });

  it('ships no glyphs or stand-ins in electron/ and shared/ string literals', () => {
    const root = process.cwd();
    const hits = ROOTS.flatMap((dir) =>
      listSources(join(root, dir)).flatMap((file) =>
        findCopyGlyphs(relative(root, file).replace(/\\/g, '/'), readFileSync(file, 'utf8')),
      ),
    );
    expect(hits).toEqual([]);
  });
});
