/**
 * Installable web app: manifest, icon, service worker and their links from the home page.
 */

const request = require('supertest');
const app = require('../../app');

describe('Installable web app', () => {
  test('serves a valid web manifest', async () => {
    const res = await request(app).get('/manifest.webmanifest');
    expect(res.status).toBe(200);
    const manifest = JSON.parse(res.text);
    expect(manifest).toMatchObject({ start_url: '/', display: 'standalone' });
    expect(manifest.icons[0].src).toBe('/icon.svg');
  });

  test('serves the icon and the service worker', async () => {
    expect((await request(app).get('/icon.svg')).status).toBe(200);
    const sw = await request(app).get('/sw.js');
    expect(sw.status).toBe(200);
    expect(sw.text).toContain('tpt-shell');
  });

  test('the service worker never caches API responses', async () => {
    const sw = await request(app).get('/sw.js');
    expect(sw.text).toContain("startsWith('/api/')");
  });

  test('the home page links the manifest and registers the service worker', async () => {
    const page = await request(app).get('/');
    expect(page.status).toBe(200);
    expect(page.text).toContain('rel="manifest" href="/manifest.webmanifest"');
    expect(page.text).toContain('navigator.serviceWorker.register("/sw.js")');
  });
});
