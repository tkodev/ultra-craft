import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export function createEncryption(key: string) {
  const bytes = Buffer.from(key, 'base64');
  if (bytes.length !== 32 || bytes.toString('base64') !== key) {
    throw new Error('The credential key must be 32 bytes encoded as standard base64');
  }

  return {
    seal(value: unknown, scope: string) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', bytes, iv, { authTagLength: 16 });
      cipher.setAAD(Buffer.from(scope));
      const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
      return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), ciphertext.toString('base64')].join('.');
    },
    open(ciphertext: string, scope: string): unknown {
      try {
        const [version, iv, tag, encrypted, ...rest] = ciphertext.split('.');
        if (version !== 'v1' || !iv || !tag || !encrypted || rest.length) throw new Error();
        const decipher = createDecipheriv('aes-256-gcm', bytes, Buffer.from(iv, 'base64'), { authTagLength: 16 });
        decipher.setAAD(Buffer.from(scope));
        decipher.setAuthTag(Buffer.from(tag, 'base64'));
        const plain = Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64')), decipher.final()]);
        return JSON.parse(plain.toString('utf8'));
      } catch {
        throw new Error('Could not decrypt stored credentials');
      }
    },
  };
}
