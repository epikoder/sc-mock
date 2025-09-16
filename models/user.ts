import Database from "bun:sqlite";
import { Hash } from "../utils/crypto";

export type DatabaseUser = {
  id: string;
  email: string;
  full_name: string;
  meta: string;
  email_verified_at: string;
};

export type User = Omit<DatabaseUser, "meta"> & { meta: Record<string, any> };

export class UserModel {
  constructor(private db: Database) {}

  find_one(email: string): User | null {
    const u = this.db
      .prepare<DatabaseUser, [string]>("SELECT * FROM users WHERE email = ?")
      .get(email);
    return u ? { ...u, meta: JSON.parse(u.meta) } : null;
  }

  insert_one(email: string, full_name: string, password?: string) {
    const id = crypto.randomUUID();

    const insertStmt = this.db.prepare(
      "INSERT INTO users(id, email, full_name) VALUES (?, ?, ?)",
    );
    const updateStmt = this.db.prepare(
      "UPDATE users SET meta = ? WHERE id = ?",
    );

    const txn = this.db.transaction(() => {
      insertStmt.run(id, email, full_name);

      if (password) {
        updateStmt.run(JSON.stringify({ password: Hash.make(password) }), id);
      }
    });

    txn();
  }

  verifyEmail(email: string): [User | null, boolean] {
    const u = this.db
      .prepare<
        DatabaseUser,
        [string]
      >("UPDATE users SET email_verified_at = CURRENT_TIMESTAMP WHERE email = ? RETURNING *")
      .get(email);
    return u ? [{ ...u, meta: JSON.parse(u.meta) }, true] : [null, false];
  }
}
