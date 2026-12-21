import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The app ships no icons and no decorative glyphs: every control, status and
 * empty state says what it is in words (DESIGN.md, Iconography). These checks
 * keep it that way. ui-glyphs.test.ts covers emoji and the middot family; this
 * file covers icon libraries, hand-drawn icon SVGs, symbol glyphs, dashes and
 * three-dot ellipses.
 */

const repoRoot = process.cwd();
const SKIP_DIRS = new Set(['node_modules', 'venv', '.venv', '__pycache__', 'dist', 'build', 'release', 'dist-electron', 'resources', '.git']);

function listFiles(directory: string, extensions: Set<string>): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory).flatMap((entry) => {
    if (SKIP_DIRS.has(entry)) return [];
    const entryPath = join(directory, entry);
    const stats = statSync(entryPath);
    if (stats.isDirectory()) return listFiles(entryPath, extensions);
    return extensions.has(extname(entryPath)) ? [entryPath] : [];
  });
}

const rel = (filePath: string) => relative(repoRoot, filePath).split(sep).join('/');
const isTestFile = (filePath: string) => /\.test\.tsx?$/.test(filePath);

const appSource = listFiles(join(repoRoot, 'src'), new Set(['.ts', '.tsx', '.css']));
const appSourceNoTests = appSource.filter((filePath) => !isTestFile(filePath));

/**
 * SVG that draws real data or real geometry, not an icon: graph edges, masks,
 * canvas overlays, progress that shows actual values. Each entry names the
 * file; anything else drawing an <svg> is an icon and fails the check.
 */
const FUNCTIONAL_SVG_FILES = new Set<string>([
  // Draws the real connections between workflow nodes.
  'src/components/workflow/WorkflowGraphEditor.tsx',
  // Draws the region mask the user paints.
  'src/components/edit/RegionMaskDrawer.tsx',
  // A progress ring driven by the real step count (aria-hidden; the readout is text).
  'src/components/canvas/GenerationProgress.tsx',
  // The iteration graph's nodes and edges over the canvas.
  'src/components/iteration/IterationCanvasOverlay.tsx',
]);

function linesMatching(filePaths: string[], pattern: RegExp): string[] {
  return filePaths.flatMap((filePath) =>
    readFileSync(filePath, 'utf8')
      .split(/\r?\n/)
      .flatMap((line, index) => (pattern.test(line) ? [`${rel(filePath)}:${index + 1}`] : [])),
  );
}

describe('icon-free UI', () => {
  it('imports no icon library', () => {
    const iconImports = linesMatching(appSource, new RegExp(`from ['"]${'lucide'}-react['"]`));
    expect(iconImports).toEqual([]);

    const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })).not.toContain(`${'lucide'}-react`);
  });

  it('draws no icon SVGs', () => {
    const svgFiles = appSourceNoTests
      .filter((filePath) => filePath.endsWith('.tsx'))
      .filter((filePath) => /<svg[\s>]/.test(readFileSync(filePath, 'utf8')))
      .map(rel)
      .filter((path) => !FUNCTIONAL_SVG_FILES.has(path));

    expect(svgFiles).toEqual([]);
  });

  it('ships no symbol glyphs standing in for icons', () => {
    // Arrows, technical symbols (command, enter), geometric shapes (triangles,
    // squares, circles), the degree sign. Written as escapes so this file does
    // not match itself.
    const symbolPattern = /[\u2190-\u21FF\u2300-\u23FF\u25A0-\u25FF\u00B0]/u;
    expect(linesMatching(appSource, symbolPattern)).toEqual([]);
  });

  it('ends no visible string with three dots', () => {
    // "Loading..." and "Search assets..." read as unfinished. A string literal
    // ending in three periods is copy; a spread (...props) never ends in a quote.
    const ellipsisPattern = /\.\.\.['"`]/;
    expect(linesMatching(appSourceNoTests, ellipsisPattern)).toEqual([]);
  });
});

describe('no em or en dashes anywhere in the app', () => {
  const dashPattern = /[\u2013\u2014]/u;
  const roots: Array<[string, Set<string>]> = [
    ['src', new Set(['.ts', '.tsx', '.css'])],
    ['electron', new Set(['.ts', '.cjs', '.mjs', '.js'])],
    ['shared', new Set(['.ts'])],
    ['backend', new Set(['.py'])],
    ['scripts', new Set(['.cjs', '.mjs', '.js', '.ts', '.ps1', '.iss'])],
  ];

  it.each(roots)('%s', (root, extensions) => {
    expect(linesMatching(listFiles(join(repoRoot, root), extensions), dashPattern)).toEqual([]);
  });

  it('index.html', () => {
    expect(linesMatching([join(repoRoot, 'index.html')], dashPattern)).toEqual([]);
  });
});
