// Entry point of the session-load replay harness. THROWAWAY, like the rest of
// `probe/` (see `probe/session-load/README.md`).
//
// Plain JavaScript on purpose: it registers synchronous module hooks so that
// the extensionless relative imports `src/` uses (`from './errors'`) resolve
// to `<specifier>.ts` or `<specifier>/index.ts`, then imports the TypeScript
// entry, which Node runs with its built-in type stripping. No tsx, bundler or
// test runner is involved, and nothing is generated on disk.
//
// `registerHooks` runs its hooks in this thread, so the harness needs neither a
// worker nor a child process, and it runs under
// `node --permission --allow-fs-read=* --allow-fs-write=<out> --allow-addons`.

import { statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

function isFile(url) {
  try {
    return statSync(fileURLToPath(url)).isFile();
  } catch {
    // A candidate that cannot be stat'ed is simply not the file this import
    // names; the next candidate, or Node's own resolution, decides.
    return false;
  }
}

function isRelative(specifier) {
  return specifier.startsWith('./') || specifier.startsWith('../');
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const parent = context.parentURL;
    if (parent !== undefined && parent.endsWith('.ts') && isRelative(specifier)) {
      const base = new URL(specifier, parent);
      if (!isFile(base.href)) {
        for (const candidate of [`${base.href}.ts`, `${base.href}/index.ts`]) {
          if (isFile(candidate)) return nextResolve(candidate, context);
        }
      }
    }
    return nextResolve(specifier, context);
  },
  // Every `.ts` file the harness reaches is an ES module. Saying so here
  // spares Node the CommonJS-first parse it otherwise attempts for `src/`
  // files, whose package.json declares no `type`.
  load(url, context, nextLoad) {
    if (url.startsWith('file:') && url.endsWith('.ts')) {
      return nextLoad(url, { ...context, format: 'module-typescript' });
    }
    return nextLoad(url, context);
  },
});

const { main } = await import('./main.ts');
process.exitCode = await main(process.argv.slice(2), {
  out: (line) => process.stdout.write(`${line}\n`),
  err: (line) => process.stderr.write(`${line}\n`),
});
