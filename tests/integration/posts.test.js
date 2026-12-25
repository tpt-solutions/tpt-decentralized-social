/**
 * Posts API Integration Tests
 * Runs against the real test database (see .env.test) through the Express app.
 */

const request = require('supertest');
const { db, createTables } = require('../../config/database');
const app = require('../../app');
const { issueSession } = require('../../utils/auth');
const { createTestUser } = require('../helpers/testHelpers');

const AUTHOR_EMAIL = 'posts-author@example.com';
const READER_EMAIL = 'posts-reader@example.com';
const AUTHOR_USERNAME = 'postauthor';
const READER_USERNAME = 'postreader';

describe('Posts API Integration', () => {
  let author;
  let reader;
  let authorToken;
  let readerToken;

  beforeAll(async () => {
    await db.connect();
    await createTables();

    // Remove leftovers from a previous run (posts first: they reference users)
    await db.query(
      `DELETE FROM posts WHERE user_id IN
         (SELECT id FROM users WHERE email = ANY($1) OR username = ANY($2))`,
      [[AUTHOR_EMAIL, READER_EMAIL], [AUTHOR_USERNAME, READER_USERNAME]]
    );
    await db.query(
      'DELETE FROM users WHERE email = ANY($1) OR username = ANY($2)',
      [[AUTHOR_EMAIL, READER_EMAIL], [AUTHOR_USERNAME, READER_USERNAME]]
    );

    author = await createTestUser({
      email: AUTHOR_EMAIL,
      password: 'TestPassword123!',
      username: AUTHOR_USERNAME
    });
    reader = await createTestUser({
      email: READER_EMAIL,
      password: 'TestPassword123!',
      username: READER_USERNAME
    });

    authorToken = await issueSession({ userId: author.id, email: author.email });
    readerToken = await issueSession({ userId: reader.id, email: reader.email });
  });

  afterAll(async () => {
    if (author && reader) {
      await db.query('DELETE FROM posts WHERE user_id = ANY($1)', [[author.id, reader.id]]);
      await db.query('DELETE FROM users WHERE id = ANY($1)', [[author.id, reader.id]]);
    }
    await db.end();
  });

  describe('authentication', () => {
    test('GET /api/posts returns 401 without a token', async () => {
      await request(app).get('/api/posts').expect(401);
    });

    test('POST /api/posts returns 401 with an invalid token', async () => {
      await request(app)
        .post('/api/posts')
        .set('Authorization', 'Bearer not-a-real-token')
        .send({ content: 'hello' })
        .expect(401);
    });
  });

  describe('POST /api/posts', () => {
    test('rejects missing content with 400', async () => {
      const response = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${authorToken}`)
        .send({ isPublic: true })
        .expect(400);

      expect(response.body.error).toBe('Content is required');
    });

    test('rejects whitespace-only content with 400', async () => {
      await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${authorToken}`)
        .send({ content: '   ' })
        .expect(400);
    });

    test('rejects content over the length limit with 400', async () => {
      await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${authorToken}`)
        .send({ content: 'x'.repeat(5001) })
        .expect(400);
    });

    test('rejects a non-boolean isPublic with 400', async () => {
      await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${authorToken}`)
        .send({ content: 'hello', isPublic: 'yes' })
        .expect(400);
    });

    test('rejects tags that are not an array of strings with 400', async () => {
      await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${authorToken}`)
        .send({ content: 'hello', tags: 'privacy' })
        .expect(400);
    });

    test('creates a public post and returns it with 201', async () => {
      const response = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${authorToken}`)
        .send({ content: 'Hello, public world', isPublic: true, tags: ['privacy'] })
        .expect(201);

      expect(response.body).toMatchObject({
        user_id: author.id,
        content: 'Hello, public world',
        is_public: true,
        tags: ['privacy']
      });
    });

    test('defaults to a private post with no tags', async () => {
      const response = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${authorToken}`)
        .send({ content: 'Just for me' })
        .expect(201);

      expect(response.body.is_public).toBe(false);
      expect(response.body.tags).toEqual([]);
    });
  });

  describe('content addressing and immutability', () => {
    test('each post stores the SHA-256 of its content', async () => {
      const text = 'Content addressed post';
      const response = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${authorToken}`)
        .send({ content: text })
        .expect(201);

      const expected = require('crypto').createHash('sha256').update(text, 'utf8').digest('hex');
      expect(response.body.content_hash).toBe(expected);
    });

    test('the database refuses to change a post’s content', async () => {
      const created = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${authorToken}`)
        .send({ content: 'Original words' })
        .expect(201);

      await expect(
        db.query('UPDATE posts SET content = $1 WHERE id = $2', ['Edited words', created.body.id])
      ).rejects.toThrow(/immutable/);

      await expect(
        db.query('UPDATE posts SET content_hash = $1 WHERE id = $2', ['0'.repeat(64), created.body.id])
      ).rejects.toThrow(/immutable/);

      const row = await db.query('SELECT content FROM posts WHERE id = $1', [created.body.id]);
      expect(row.rows[0].content).toBe('Original words');
    });

    test('unrelated updates still work', async () => {
      const created = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${authorToken}`)
        .send({ content: 'Visibility can change' })
        .expect(201);

      await db.query('UPDATE posts SET is_public = true WHERE id = $1', [created.body.id]);
      const row = await db.query('SELECT is_public FROM posts WHERE id = $1', [created.body.id]);
      expect(row.rows[0].is_public).toBe(true);
    });
  });

  describe('GET /api/posts', () => {
    beforeAll(async () => {
      await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${authorToken}`)
        .send({ content: 'Author private note', isPublic: false });
    });

    test("returns the author's own posts, public and private", async () => {
      const response = await request(app)
        .get('/api/posts')
        .set('Authorization', `Bearer ${authorToken}`)
        .expect(200);

      const contents = response.body.map(p => p.content);
      expect(contents).toEqual(expect.arrayContaining([
        'Hello, public world',
        'Just for me',
        'Author private note'
      ]));
      expect(response.body[0]).toHaveProperty('author_name', AUTHOR_USERNAME);
    });

    test("other users see public posts but not the author's private ones", async () => {
      const response = await request(app)
        .get('/api/posts')
        .set('Authorization', `Bearer ${readerToken}`)
        .expect(200);

      const contents = response.body.map(p => p.content);
      expect(contents).toContain('Hello, public world');
      expect(contents).not.toContain('Just for me');
      expect(contents).not.toContain('Author private note');
    });
  });
});
