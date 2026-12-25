/**
 * Frontend pages linked from emails
 * The verification and reset emails link to these paths; they must be served.
 */

const request = require('supertest');
const app = require('../../app');

describe('Email link pages', () => {
  test('/verify-email is served and calls the verification API', async () => {
    const res = await request(app).get('/verify-email?token=abc').expect(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('/api/auth/verify-email');
    expect(res.text).toContain('/api/auth/resend-verification');
  });

  test('/reset-password is served and calls the reset API', async () => {
    const res = await request(app).get('/reset-password?token=abc').expect(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('/api/auth/reset-password');
  });

  test('pages render their text with textContent, not HTML', async () => {
    const res = await request(app).get('/verify-email').expect(200);
    expect(res.text).not.toMatch(/innerHTML/);
  });
});
