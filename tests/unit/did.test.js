const crypto = require('crypto');
const {
  base58btcEncode,
  base58btcDecode,
  didFromPublicKey,
  publicKeyFromDid,
  generateDidKeyPair,
  didDocument
} = require('../../utils/did');

// Known Ed25519 keys and their did:key identifiers. Both pairs are used by
// published did:key examples; the RFC 8032 test 1 key is d75a98...
const VECTORS = [
  { hex: 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a', did: 'did:key:z6MktwupdmLXVVqTzCw4i46r4uGyosGXRnR3XjN4Zq7oMMsw' },
  { hex: '3b6a27bcceb6a42d62a3a8d02a6f0d73653215771de243a63ac048a18b59da29', did: 'did:key:z6MkiTBz1ymuepAQ4HEHYSF1H8quG5GLVVQR3djdX3mDooWp' }
];
const VECTOR_HEX = VECTORS[0].hex;
const VECTOR_DID = VECTORS[0].did;

describe('base58btc', () => {
  test('round-trips arbitrary bytes, including leading zeros', () => {
    const samples = [Buffer.from([0, 0, 1, 2, 255]), Buffer.from([0]), Buffer.from('hello')];
    for (const buf of samples) {
      expect(base58btcDecode(base58btcEncode(buf))).toEqual(buf);
    }
  });

  test('encodes leading zero bytes as leading 1s', () => {
    expect(base58btcEncode(Buffer.from([0, 0]))).toBe('11');
  });

  test('rejects characters outside the alphabet', () => {
    expect(() => base58btcDecode('0OIl')).toThrow('Invalid base58 character');
  });
});

describe('did:key', () => {
  test('matches the known Ed25519 test vectors', () => {
    for (const v of VECTORS) {
      expect(didFromPublicKey(Buffer.from(v.hex, 'hex'))).toBe(v.did);
    }
  });

  test('recovers the public key from the identifier', () => {
    for (const v of VECTORS) {
      expect(publicKeyFromDid(v.did).toString('hex')).toBe(v.hex);
    }
  });

  test('rejects keys of the wrong length', () => {
    expect(() => didFromPublicKey(Buffer.alloc(31))).toThrow('32 bytes');
  });

  test('rejects identifiers that are not Ed25519 did:key', () => {
    expect(() => publicKeyFromDid('did:web:example.com')).toThrow('Not an Ed25519');
    expect(() => publicKeyFromDid('did:key:z')).toThrow('Not an Ed25519');
  });

  test('a generated key pair signs, and the DID verifies the signature', () => {
    const { did, privateKeyDer } = generateDidKeyPair();
    const privateKey = crypto.createPrivateKey({
      key: Buffer.from(privateKeyDer, 'base64'),
      format: 'der',
      type: 'pkcs8'
    });
    const message = Buffer.from('signed by the DID');
    const signature = crypto.sign(null, message, privateKey);

    const raw = publicKeyFromDid(did);
    const spki = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), raw]);
    const publicKey = crypto.createPublicKey({ key: spki, format: 'der', type: 'spki' });
    expect(crypto.verify(null, message, publicKey, signature)).toBe(true);
  });
});

describe('DID document', () => {
  test('lists the key for authentication and assertion', () => {
    const doc = didDocument(VECTOR_DID);
    const keyId = `${VECTOR_DID}#z6MktwupdmLXVVqTzCw4i46r4uGyosGXRnR3XjN4Zq7oMMsw`;
    expect(doc.id).toBe(VECTOR_DID);
    expect(doc.verificationMethod[0]).toMatchObject({
      id: keyId,
      type: 'Ed25519VerificationKey2020',
      controller: VECTOR_DID,
      publicKeyMultibase: 'z6MktwupdmLXVVqTzCw4i46r4uGyosGXRnR3XjN4Zq7oMMsw'
    });
    expect(doc.authentication).toEqual([keyId]);
    expect(doc.assertionMethod).toEqual([keyId]);
  });
});
