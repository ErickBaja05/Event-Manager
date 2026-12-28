import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tempDir = mkdtempSync(join(tmpdir(), 'event-manager-e2e-'));
process.env.EVENT_MANAGER_E2E_TEMP_DIR = tempDir;
process.env.EVENT_MANAGER_DB_PATH = join(tempDir, 'events.sqlite');
