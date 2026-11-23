// Emits dist/*.js from src/*.ts with Node's built-in type stripper.
// Node refuses to strip types for files under node_modules, so the published
// package must ship plain JavaScript.
import { stripTypeScriptTypes } from 'node:module';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
for (const file of readdirSync('src').filter((f) => f.endsWith('.ts'))) {
  const js = stripTypeScriptTypes(readFileSync(`src/${file}`, 'utf8'));
  writeFileSync(`dist/${file.replace(/\.ts$/, '.js')}`, js);
}
