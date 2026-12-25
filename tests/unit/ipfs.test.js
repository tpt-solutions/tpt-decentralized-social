const { base32Encode, rawCid, readIpfsConfig, pinContent } = require('../../utils/ipfs');

const API = 'http://ipfs.example.invalid:5001';

describe('base32', () => {
  test('matches RFC 4648 lowercase, unpadded', () => {
    expect(base32Encode(Buffer.from(''))).toBe('');
    expect(base32Encode(Buffer.from('f'))).toBe('my');
    expect(base32Encode(Buffer.from('foobar'))).toBe('mzxw6ytboi');
  });
});

describe('rawCid', () => {
  test('matches known CIDv1 raw-leaf identifiers', () => {
    expect(rawCid('')).toBe('bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku');
    expect(rawCid('hello world')).toBe('bafkreifzjut3te2nhyekklss27nh3k72ysco7y32koao5eei66wof36n5e');
  });

  test('changes with the content', () => {
    expect(rawCid('a')).not.toBe(rawCid('b'));
    expect(rawCid(Buffer.from('a'))).toBe(rawCid('a'));
  });
});

describe('readIpfsConfig', () => {
  test('is off unless IPFS_ENABLED is true', () => {
    expect(readIpfsConfig({ IPFS_HOST: 'localhost' })).toBeNull();
    expect(readIpfsConfig({ IPFS_ENABLED: 'false' })).toBeNull();
  });

  test('builds the API URL from the host settings', () => {
    expect(readIpfsConfig({ IPFS_ENABLED: 'true' })).toEqual({ apiUrl: 'http://localhost:5001' });
    expect(readIpfsConfig({
      IPFS_ENABLED: 'true', IPFS_PROTOCOL: 'https', IPFS_HOST: 'node.example.invalid', IPFS_PORT: '443'
    })).toEqual({ apiUrl: 'https://node.example.invalid:443' });
  });
});

describe('pinContent', () => {
  const content = 'pin me';
  const cid = rawCid(content);

  test('posts to the add endpoint with raw CIDv1 and pinning, and returns the CID', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: true, json: async () => ({ Hash: cid }) }));
    await expect(pinContent(content, { apiUrl: API, fetchImpl })).resolves.toBe(cid);

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toContain(`${API}/api/v0/add?`);
    expect(url).toContain('cid-version=1');
    expect(url).toContain('raw-leaves=true');
    expect(url).toContain('pin=true');
    expect(init.method).toBe('POST');
  });

  test('rejects a node that returns a different CID', async () => {
    const fetchImpl = async () => ({ ok: true, json: async () => ({ Hash: 'bafkwrong' }) });
    await expect(pinContent(content, { apiUrl: API, fetchImpl })).rejects.toThrow('expected ' + cid);
  });

  test('rejects HTTP errors and unreachable nodes', async () => {
    await expect(pinContent(content, { apiUrl: API, fetchImpl: async () => ({ ok: false, status: 500 }) }))
      .rejects.toThrow('IPFS HTTP 500');
    await expect(pinContent(content, { apiUrl: API, fetchImpl: async () => { throw new Error('ECONNREFUSED'); } }))
      .rejects.toThrow('ECONNREFUSED');
  });
});
