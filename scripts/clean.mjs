import { rmSync } from 'node:fs';

for (const target of ['dist', 'dist-electron', 'release']) {
  rmSync(target, { recursive: true, force: true });
}
