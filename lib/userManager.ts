import bcrypt from 'bcryptjs';
import { isConfiguredDevelopmentPassword, isLegacyDefaultAdminHash, isRetiredAdminPassword } from './adminPassword';
import { getDatabase, transaction } from './database';

const manuallySetAdminPassword = 'manually_set_admin_password';

interface User {
  username: string;
  passwordHash: string;
  role: string;
  createdAt: string;
  updatedAt: string;
}

export class UserManager {
  getUser(username: string): User | null {
    const row = getDatabase().prepare('SELECT * FROM users WHERE username = ?').get(username);
    return row ? { username: String(row.username), passwordHash: String(row.passwordHash), role: String(row.role), createdAt: String(row.createdAt), updatedAt: String(row.updatedAt) } : null;
  }

  async verifyPassword(username: string, password: string): Promise<boolean> {
    const user = this.getUser(username);
    if (!user) return false;
    if (username === 'admin' && (isLegacyDefaultAdminHash(user.passwordHash) || isRetiredAdminPassword(password))
      && !isConfiguredDevelopmentPassword(password)) {
      const explicit = getDatabase().prepare('SELECT value FROM metadata WHERE key = ?').get(manuallySetAdminPassword);
      if (explicit?.value !== user.passwordHash) return false;
    }
    return bcrypt.compare(password, user.passwordHash);
  }

  async updatePassword(username: string, newPassword: string): Promise<boolean> {
    const hash = await bcrypt.hash(newPassword, 10);
    const db = getDatabase();
    return transaction(db, () => {
      const updated = db.prepare('UPDATE users SET passwordHash = ?, updatedAt = ? WHERE username = ?')
        .run(hash, new Date().toISOString(), username).changes > 0;
      if (updated && username === 'admin') {
        // Scope the explicit selection to this hash so an earlier selection cannot enable a default account.
        if (isRetiredAdminPassword(newPassword)) {
          db.prepare('INSERT OR REPLACE INTO metadata (key, value) VALUES (?, ?)').run(manuallySetAdminPassword, hash);
        } else {
          db.prepare('DELETE FROM metadata WHERE key = ?').run(manuallySetAdminPassword);
        }
      }
      return updated;
    });
  }

  async createUser(username: string, password: string, role = 'user'): Promise<boolean> {
    const hash = await bcrypt.hash(password, 10);
    const now = new Date().toISOString();
    return getDatabase().prepare('INSERT OR IGNORE INTO users VALUES (?, ?, ?, ?, ?)').run(username, hash, role, now, now).changes > 0;
  }

  deleteUser(username: string): boolean {
    return getDatabase().prepare('DELETE FROM users WHERE username = ?').run(username).changes > 0;
  }

  getAllUsers(): Omit<User, 'passwordHash'>[] {
    return getDatabase().prepare('SELECT username, role, createdAt, updatedAt FROM users ORDER BY username').all()
      .map(row => ({ username: String(row.username), role: String(row.role), createdAt: String(row.createdAt), updatedAt: String(row.updatedAt) }));
  }
}

export const userManager = new UserManager();
