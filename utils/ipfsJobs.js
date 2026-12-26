/**
 * IPFS work queue: pins that failed at post time, and unpins for deleted posts.
 *
 * Jobs survive restarts because they live in the ipfs_jobs table. A failed job is retried
 * with exponential backoff (2, 4, 8 ... minutes) until MAX_ATTEMPTS, after which it stays
 * in the table with its last error for an operator to look at.
 */

const { pinContent } = require('./ipfs');

const MAX_ATTEMPTS = 8;
const BATCH_SIZE = 20;
const UNPIN_TIMEOUT_MS = 5000;

async function enqueuePin(db, postId) {
  await db.query(`INSERT INTO ipfs_jobs (kind, post_id) VALUES ('pin', $1)`, [postId]);
}

async function enqueueUnpin(db, cid) {
  await db.query(`INSERT INTO ipfs_jobs (kind, cid) VALUES ('unpin', $1)`, [cid]);
}

async function unpin(cid, { apiUrl, fetchImpl }) {
  const res = await fetchImpl(
    `${apiUrl}/api/v0/pin/rm?arg=${encodeURIComponent(cid)}`,
    { method: 'POST', signal: AbortSignal.timeout(UNPIN_TIMEOUT_MS) }
  );
  if (res.ok) return;
  // Already unpinned (for example, pinned on another node only): nothing left to do
  const text = typeof res.text === 'function' ? await res.text() : '';
  if (/not pinned/i.test(text)) return;
  throw new Error(`IPFS unpin HTTP ${res.status}`);
}

async function runJob(db, job, opts) {
  if (job.kind === 'pin') {
    const post = await db.query('SELECT id, content FROM posts WHERE id = $1', [job.post_id]);
    if (post.rows.length === 0) return; // the post was deleted: nothing to pin
    const cid = await pinContent(post.rows[0].content, opts);
    await db.query('UPDATE posts SET cid = $2 WHERE id = $1', [job.post_id, cid]);
    return;
  }
  if (job.kind === 'unpin') {
    await unpin(job.cid, opts);
    return;
  }
  throw new Error(`unknown job kind ${job.kind}`);
}

/**
 * Runs every job that is due, in a batch.
 * @returns {Promise<{done: number, failed: number}>}
 */
async function runIpfsJobs(db, { apiUrl, fetchImpl = globalThis.fetch }) {
  const due = await db.query(
    `SELECT id, kind, cid, post_id, attempts FROM ipfs_jobs
     WHERE done_at IS NULL AND next_attempt_at <= NOW() AND attempts < $1
     ORDER BY next_attempt_at
     LIMIT $2`,
    [MAX_ATTEMPTS, BATCH_SIZE]
  );

  let done = 0;
  let failed = 0;
  for (const job of due.rows) {
    try {
      await runJob(db, job, { apiUrl, fetchImpl });
      await db.query('UPDATE ipfs_jobs SET done_at = NOW(), last_error = NULL WHERE id = $1', [job.id]);
      done++;
    } catch (err) {
      failed++;
      await db.query(
        `UPDATE ipfs_jobs
         SET attempts = attempts + 1,
             last_error = $2,
             next_attempt_at = NOW() + (power(2, attempts + 1) || ' minutes')::interval
         WHERE id = $1`,
        [job.id, String(err.message).slice(0, 500)]
      );
    }
  }
  return { done, failed };
}

/** Runs the queue on an interval inside the server process. Runs never overlap. */
function startIpfsWorker({ db, apiUrl, intervalMs = 60000, logger = console }) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const result = await runIpfsJobs(db, { apiUrl });
      if (result.done || result.failed) {
        logger.log(`IPFS jobs: ${result.done} done, ${result.failed} failed`);
      }
    } catch (err) {
      logger.error('IPFS job run failed:', err.message);
    } finally {
      running = false;
    }
  }, intervalMs);
  return { stop: () => clearInterval(timer) };
}

module.exports = { MAX_ATTEMPTS, enqueuePin, enqueueUnpin, runIpfsJobs, startIpfsWorker };
