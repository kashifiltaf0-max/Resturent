#!/usr/bin/env node
/**
 * Creates local `.env` files from the committed templates. Existing files are never overwritten —
 * a developer's local database URL or port must survive re-running setup.
 */
import { copyFile, access } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const targets = [
  ['apps/api/.env.example', 'apps/api/.env'],
  ['apps/customer-web/.env.example', 'apps/customer-web/.env'],
  ['apps/management-web/.env.example', 'apps/management-web/.env'],
];

const exists = async (file) =>
  access(file).then(
    () => true,
    () => false,
  );

for (const [example, target] of targets) {
  const examplePath = path.join(root, example);
  const targetPath = path.join(root, target);

  if (await exists(targetPath)) {
    console.log(`[env] kept existing ${target}`);
    continue;
  }

  await copyFile(examplePath, targetPath);
  console.log(`[env] created ${target} from ${example}`);
}

console.log('[env] done. Values are development defaults; see .env.example for production notes.');
