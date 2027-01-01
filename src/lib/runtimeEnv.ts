import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

/** Only startup variables are loaded. A private resume snapshot is handled by resume storage. */
export function isSiteBuild(): boolean {
  return process.env.SITE_BUILD === '1' || process.env.NEXT_PHASE === 'phase-production-build';
}

const state = globalThis as typeof globalThis & { __mokeRuntimeEnvLoaded?: boolean };

export function loadRuntimeEnv(): void {
  if (isSiteBuild() || state.__mokeRuntimeEnvLoaded) return;
  const filename = path.join(process.cwd(), 'db', '.env');
  if (!fs.existsSync(filename)) return;
  const fields = parseEnv(fs.readFileSync(filename, 'utf8'));
  for (const [key, value] of Object.entries(fields)) {
    if (!/^(JWT_|QQ_|INITIAL_ADMIN_|BLOG_|GAME_)/.test(key) && key !== 'LOGIN_VERIFICATION_EMAIL' && key !== 'GITHUB_PAT' && key !== 'SITE_HTTPS_ENABLED') continue;
    // Explicit process environment (including Docker --env-file) takes precedence.
    if (process.env[key] === undefined) process.env[key] = value;
  }
  state.__mokeRuntimeEnvLoaded = true;
}
