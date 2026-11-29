import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

export class JwtConfigurationError extends Error {}

function requireJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret.trim(), 'utf8') < 32) {
    throw new JwtConfigurationError('JWT_SECRET 必须配置为至少 32 字节的随机密钥');
  }
  return secret;
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export function generateToken(payload: any): string {
  return jwt.sign(payload, requireJwtSecret(), { expiresIn: '24h' });
}

export function verifyToken(token: string): any {
  try {
    return jwt.verify(token, requireJwtSecret());
  } catch (error) {
    return null;
  }
}

export function getTokenFromRequest(request: Request): string | null {
  const authHeader = request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  return authHeader.substring(7);
}
