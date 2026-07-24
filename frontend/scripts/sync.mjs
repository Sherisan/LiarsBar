// After `vite build`, copy the static bundle into both backends' web roots so
// either server can serve the freshly built React app.
//   - Node API   serves  ../../public
//   - ASP.NET API serves ../../dotnet/wwwroot
import { cpSync, rmSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, '..', 'dist');
const targets = [
  resolve(here, '..', '..', 'public'),
  resolve(here, '..', '..', 'dotnet', 'wwwroot'),
];

if (!existsSync(dist)) {
  console.error('No dist/ found — run vite build first.');
  process.exit(1);
}

for (const target of targets) {
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  cpSync(dist, target, { recursive: true });
  console.log('  synced build → ' + target);
}
