/**
 * Renewal reminders and the IPFS work queue, against the real test database.
 * The IPFS node and the mailer are replaced with fakes; no network is used.
 */

const crypto = require('crypto');
const request = require('supertest');
const { db, createTables } = require('../../config/database');
const app = require('../../app');
const { issueSession } = require('../../utils/auth');
const { rawCid } = require('../../utils/ipfs');
const { enqueuePin, enqueueUnpin, runIpfsJobs, startIpfsWorker, MAX_ATTEMPTS } = require('../../utils/ipfsJobs');
const { sendRenewalReminders, startRenewalWorker } = require('../../utils/renewals');
const { createTestUser } = require('../helpers/testHelpers');

const LIKE = 'jobs-%@example.com';

beforeAll(async () => { await db.connect(); });
afterAll(async () => { await db.end(); });
const API = 'http://ipfs.example.invalid:5001';

async function cleanup() {
  const users = 'SELECT id FROM users WHERE email LIKE $1';
  await db.query(`DELETE FROM renewal_reminders WHERE user_id IN (${users})`, [LIKE]);
  await db.query(`DELETE FROM subscriptions WHERE user_id IN (${users})`, [LIKE]);
  await db.query(`DELETE FROM posts WHERE user_id IN (${users})`, [LIKE]);
  await db.query('DELETE FROM users WHERE email LIKE $1', [LIKE]);
  await db.query(`DELETE FROM ipfs_jobs WHERE cid LIKE 'bafkjobs%' OR post_id IS NULL AND cid IS NULL`);
}

async function makeUser(name) {
  const user = await createTestUser({
    email: `jobs-${name}@example.com`,
    password: 'TestPassword123!',
    username: `jobsuser${name}`
  });
  const token = await issueSession({ userId: user.id, email: user.email });
  return { ...user, token };
}

async function periodEndingIn(userId, days) {
  await db.query(
    `INSERT INTO subscriptions (user_id, plan, status, stripe_subscription_id, period_end, created_at, updated_at)
     VALUES ($1, 'pro', 'active', NULL, NOW() + ($2 || ' days')::interval, NOW(), NOW())`,
    [userId, String(days)]
  );
}

describe('Renewal reminders', () => {
  beforeAll(async () => {
    await createTables();
    await cleanup();
  });
  afterAll(async () => {
    await cleanup();
  });

  test('emails once, only when the period ends within three days', async () => {
    const soon = await makeUser('soon');
    const later = await makeUser('later');
    await periodEndingIn(soon.id, 2);
    await periodEndingIn(later.id, 10);
    const sendMail = jest.fn(async () => 'smtp');

    const first = await sendRenewalReminders(db, { sendMail });
    expect(first).toEqual({ sent: 1, failed: 0 });
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: soon.email });
    expect(sendMail.mock.calls[0][0].text).toMatch(/ends on \d{4}-\d{2}-\d{2}/);

    const second = await sendRenewalReminders(db, { sendMail });
    expect(second).toEqual({ sent: 0, failed: 0 });
  });

  test('a failed send is retried on the next run', async () => {
    const user = await makeUser('retry');
    await periodEndingIn(user.id, 1);

    const failing = jest.fn(async () => { throw new Error('smtp down'); });
    expect(await sendRenewalReminders(db, { sendMail: failing })).toEqual({ sent: 0, failed: 1 });

    const working = jest.fn(async () => 'smtp');
    expect(await sendRenewalReminders(db, { sendMail: working })).toEqual({ sent: 1, failed: 0 });
  });
});

describe('IPFS work queue', () => {
  let user;
  let token;

  beforeAll(async () => {
    await createTables();
    await cleanup();
    user = await makeUser('ipfs');
    token = user.token;
  });
  afterAll(async () => {
    await cleanup();
  });

  beforeEach(async () => {
    await db.query('DELETE FROM ipfs_jobs');
  });

  async function insertPost(content, cid = null) {
    const r = await db.query(
      `INSERT INTO posts (user_id, content, content_hash, is_public, tags, cid, created_at, updated_at)
       VALUES ($1, $2, NULL, false, '[]'::jsonb, $3, NOW(), NOW()) RETURNING id`,
      [user.id, content, cid]
    );
    return r.rows[0].id;
  }

  test('a pin job pins the post and records its CID', async () => {
    const content = 'queued pin ' + crypto.randomBytes(4).toString('hex');
    const postId = await insertPost(content);
    await enqueuePin(db, postId);
    const fetchImpl = jest.fn(async () => ({ ok: true, json: async () => ({ Hash: rawCid(content) }) }));

    expect(await runIpfsJobs(db, { apiUrl: API, fetchImpl })).toEqual({ done: 1, failed: 0 });
    const post = await db.query('SELECT cid FROM posts WHERE id = $1', [postId]);
    expect(post.rows[0].cid).toBe(rawCid(content));
    const job = await db.query('SELECT done_at FROM ipfs_jobs');
    expect(job.rows[0].done_at).not.toBeNull();
  });

  test('a failed pin backs off and is not retried until it is due', async () => {
    const postId = await insertPost('backoff ' + crypto.randomBytes(4).toString('hex'));
    await enqueuePin(db, postId);
    const down = jest.fn(async () => { throw new Error('ECONNREFUSED'); });

    expect(await runIpfsJobs(db, { apiUrl: API, fetchImpl: down })).toEqual({ done: 0, failed: 1 });
    // Not due yet: the next attempt is minutes away
    expect(await runIpfsJobs(db, { apiUrl: API, fetchImpl: down })).toEqual({ done: 0, failed: 0 });

    const job = await db.query('SELECT attempts, last_error, next_attempt_at > NOW() AS later FROM ipfs_jobs');
    expect(job.rows[0]).toMatchObject({ attempts: 1, later: true });
    expect(job.rows[0].last_error).toMatch(/ECONNREFUSED/);
  });

  test('a job stops after MAX_ATTEMPTS and stays for an operator', async () => {
    await db.query(
      `INSERT INTO ipfs_jobs (kind, cid, attempts) VALUES ('unpin', 'bafkjobsstuck', $1)`,
      [MAX_ATTEMPTS]
    );
    const fetchImpl = jest.fn();
    expect(await runIpfsJobs(db, { apiUrl: API, fetchImpl })).toEqual({ done: 0, failed: 0 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test('an unpin job calls the node and treats "not pinned" as done', async () => {
    await enqueueUnpin(db, 'bafkjobsa');
    await enqueueUnpin(db, 'bafkjobsb');
    const fetchImpl = jest.fn(async (url) => {
      if (url.includes('bafkjobsa')) return { ok: true };
      return { ok: false, status: 500, text: async () => 'path /bafkjobsb is not pinned' };
    });
    expect(await runIpfsJobs(db, { apiUrl: API, fetchImpl })).toEqual({ done: 2, failed: 0 });
    expect(fetchImpl.mock.calls[0][0]).toContain('/api/v0/pin/rm?arg=bafkjobsa');
  });

  test('deleting an account queues an unpin for each pinned post', async () => {
    const gone = await makeUser('gone');
    await db.query(
      `INSERT INTO posts (user_id, content, content_hash, is_public, tags, cid, created_at, updated_at)
       VALUES ($1, 'pinned one', NULL, false, '[]'::jsonb, 'bafkjobsdel', NOW(), NOW()),
              ($1, 'not pinned', NULL, false, '[]'::jsonb, NULL, NOW(), NOW())`,
      [gone.id]
    );
    const res = await request(app)
      .delete('/api/account')
      .set('Authorization', `Bearer ${gone.token}`)
      .send({ password: 'TestPassword123!' });
    expect(res.status).toBe(200);

    const jobs = await db.query(`SELECT kind, cid FROM ipfs_jobs WHERE cid = 'bafkjobsdel'`);
    expect(jobs.rows).toEqual([{ kind: 'unpin', cid: 'bafkjobsdel' }]);
  });

  test('an unpin the node refuses for another reason is retried, not dropped', async () => {
    await enqueueUnpin(db, 'bafkjobsrefused');
    const fetchImpl = jest.fn(async () => ({ ok: false, status: 503, text: async () => 'busy' }));
    expect(await runIpfsJobs(db, { apiUrl: API, fetchImpl })).toEqual({ done: 0, failed: 1 });
    const job = await db.query(`SELECT done_at, last_error FROM ipfs_jobs WHERE cid = 'bafkjobsrefused'`);
    expect(job.rows[0].done_at).toBeNull();
    expect(job.rows[0].last_error).toMatch(/IPFS unpin HTTP 503/);
  });
});

describe('background workers', () => {
  test('the IPFS worker and the renewal worker run on their interval and stop cleanly', async () => {
    const logger = { log: jest.fn(), error: jest.fn() };
    const ipfs = startIpfsWorker({ db, apiUrl: API, intervalMs: 10, logger });
    const renewal = startRenewalWorker({ db, intervalMs: 10, logger });
    await new Promise(resolve => setTimeout(resolve, 60));
    ipfs.stop();
    renewal.stop();
    expect(logger.error).not.toHaveBeenCalled();
  });
});
