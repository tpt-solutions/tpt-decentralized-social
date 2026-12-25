const {
  TRANSFER_TOPIC,
  addressToTopic,
  topicToAddress,
  formatUsdc,
  readCryptoConfig,
  createRpcClient
} = require('../../utils/chainWatcher');

describe('chain helpers', () => {
  test('TRANSFER_TOPIC is the ERC-20 Transfer event signature hash', () => {
    expect(TRANSFER_TOPIC).toBe('0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef');
  });

  test('address topics are left-padded to 32 bytes and back', () => {
    const addr = '0xAbCdEf0123456789AbCdEf0123456789AbCdEf01';
    const topic = addressToTopic(addr);
    expect(topic).toHaveLength(66);
    expect(topic.slice(0, 26)).toBe('0x' + '0'.repeat(24));
    expect(topicToAddress(topic)).toBe(addr.toLowerCase());
  });

  test('formats USDC base units with six decimals', () => {
    expect(formatUsdc(9990000n)).toBe('9.990000');
    expect(formatUsdc('19990000')).toBe('19.990000');
    expect(formatUsdc(5n)).toBe('0.000005');
    expect(formatUsdc(0n)).toBe('0.000000');
  });
});

describe('readCryptoConfig', () => {
  const full = {
    CRYPTO_MERCHANT_ADDRESS: '0x1111111111111111111111111111111111111111',
    CRYPTO_USDC_ADDRESS: '0x2222222222222222222222222222222222222222',
    CRYPTO_CHAIN_ID: '8453',
    CRYPTO_RPC_URL: 'https://rpc.example.invalid'
  };

  test('returns lowercase addresses, chain id and defaults', () => {
    const cfg = readCryptoConfig({ ...full, CRYPTO_MERCHANT_ADDRESS: '0xABCDEF0000000000000000000000000000000000' });
    expect(cfg).toMatchObject({
      merchant: '0xabcdef0000000000000000000000000000000000',
      chainId: 8453,
      confirmations: 12,
      startBlock: null
    });
  });

  test('is null when any required setting is missing', () => {
    expect(readCryptoConfig({ ...full, CRYPTO_MERCHANT_ADDRESS: '' })).toBeNull();
    expect(readCryptoConfig({ ...full, CRYPTO_USDC_ADDRESS: undefined })).toBeNull();
    expect(readCryptoConfig({ ...full, CRYPTO_CHAIN_ID: 'abc' })).toBeNull();
  });
});

describe('createRpcClient', () => {
  test('sends JSON-RPC and returns the result', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: true, json: async () => ({ result: '0x10' }) }));
    const rpc = createRpcClient({ url: 'https://rpc.example.invalid', fetchImpl });

    await expect(rpc.call('eth_blockNumber')).resolves.toBe('0x10');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://rpc.example.invalid');
    expect(JSON.parse(init.body)).toMatchObject({ jsonrpc: '2.0', method: 'eth_blockNumber', params: [] });
  });

  test('throws on HTTP errors and JSON-RPC errors', async () => {
    const httpFail = createRpcClient({
      url: 'x',
      fetchImpl: async () => ({ ok: false, status: 503 })
    });
    await expect(httpFail.call('eth_blockNumber')).rejects.toThrow('RPC HTTP 503');

    const rpcFail = createRpcClient({
      url: 'x',
      fetchImpl: async () => ({ ok: true, json: async () => ({ error: { message: 'rate limited' } }) })
    });
    await expect(rpcFail.call('eth_blockNumber')).rejects.toThrow('rate limited');
  });
});
