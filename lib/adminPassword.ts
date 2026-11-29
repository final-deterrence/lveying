import { createHash } from 'node:crypto';

function fingerprint(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

// 识别旧版公开密码。
export function isRetiredAdminPassword(password: string): boolean {
  return fingerprint(password) === '240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9';
}

// 识别旧版自动创建的账号，以便首次配置时替换其密码。
export function isLegacyDefaultAdminHash(hash: string): boolean {
  return fingerprint(hash) === '4cf0b84bae7a5bdd057bbc1ad526df194aa738c08c3391fad4a0207d78543711';
}

export function isConfiguredDevelopmentPassword(password: string): boolean {
  return process.env.NODE_ENV === 'development'
    && process.env.ADMIN_INITIAL_PASSWORD === password
    && isRetiredAdminPassword(password);
}

export function isValidInitialAdminPassword(password: string): boolean {
  if (isConfiguredDevelopmentPassword(password)) return true;
  return password.trim().length >= 12 && Buffer.byteLength(password, 'utf8') <= 72
    && !isRetiredAdminPassword(password);
}
