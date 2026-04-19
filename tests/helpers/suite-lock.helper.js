const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const LOCK_DIR = path.join(os.tmpdir(), 'ef-playwright-locks');
const DEFAULT_STALE_AFTER_MS = 15 * 60 * 1000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function tryRemoveStaleLock(lockPath, staleAfterMs = DEFAULT_STALE_AFTER_MS) {
  try {
    const stats = await fs.stat(lockPath);
    if (Date.now() - stats.mtimeMs > staleAfterMs) {
      await fs.unlink(lockPath).catch(() => {});
    }
  } catch (_) {}
}

async function acquireSuiteLock(name, options = {}) {
  const {
    timeoutMs = 120000,
    pollIntervalMs = 500,
    staleAfterMs = DEFAULT_STALE_AFTER_MS,
  } = options;

  await fs.mkdir(LOCK_DIR, { recursive: true });

  const safeName = String(name || 'default').replace(/[^a-z0-9-_]+/gi, '-').toLowerCase();
  const lockPath = path.join(LOCK_DIR, `${safeName}.lock`);
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    try {
      const handle = await fs.open(lockPath, 'wx');
      await handle.writeFile(JSON.stringify({
        pid: process.pid,
        createdAt: new Date().toISOString(),
        name: safeName,
      }));
      await handle.close();
      return { name: safeName, path: lockPath };
    } catch (error) {
      if (error.code !== 'EEXIST') {
        throw error;
      }

      await tryRemoveStaleLock(lockPath, staleAfterMs);
      await sleep(pollIntervalMs);
    }
  }

  throw new Error(`Timed out waiting for suite lock "${safeName}".`);
}

async function releaseSuiteLock(lockHandle) {
  if (!lockHandle?.path) {
    return;
  }

  await fs.unlink(lockHandle.path).catch(() => {});
}

module.exports = { acquireSuiteLock, releaseSuiteLock };
