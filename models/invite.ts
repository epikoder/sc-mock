import { Database } from "bun:sqlite";
import { SpaceModel, type DatabaseSpace, type SpaceMember } from "./space";
import type { DatabaseUser } from "./user";
import { Hash } from "../utils/crypto";

type Invite = {
  space_id: string;
  space_name: string;
  email: string;
  role: string;
};

export default class SpaceInvite {
  constructor(private db: Database) {}

  find_one(email: string): Invite | null {
    return this.db
      .prepare<
        Invite,
        [string]
      >("SELECT si.*, s.name as space_name FROM space_invites AS si LEFT JOIN spaces s ON si.space_id = s.id WHERE email = ?")
      .get(email);
  }

  create_one(space_id: string, email: string, role: string) {
    const invite = this.find_one(email);
    if (invite) {
      this.db
        .prepare("UPDATE space_invites SET role = ? WHERE email = ?")
        .run(role, email);
      return;
    }

    this.db
      .prepare(
        "INSERT INTO space_invites (space_id, email, role) VALUES (?, ?, ?)",
      )
      .run(space_id, email, role);
    return;
  }

  setup_user_for_space(
    space_id: string,
    email: string,
    full_name: string,
    role: string,
    password: string,
  ) {
    const __user = this.db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(email);
    if (__user) throw new Error("User with email already exist");

    const user_id = crypto.randomUUID();

    const insertStmt = this.db.prepare(
      "INSERT INTO users(id, email, full_name, email_verified_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)",
    );
    const updateStmt = this.db.prepare(
      "UPDATE users SET meta = ? WHERE id = ?",
    );
    const setupMemberStmt = this.db.prepare(
      "INSERT INTO space_members (user_id, space_id, role) VALUES (?, ?, ?)",
    );

    const txn = this.db.transaction(() => {
      insertStmt.run(user_id, email, full_name);
      updateStmt.run(
        JSON.stringify({ password: Hash.make(password) }),
        user_id,
      );
      setupMemberStmt.run(user_id, space_id, role);
    });
    txn();

    this.db.prepare("DELETE FROM space_invites WHERE email = ?").run(email);

    const u = this.db
      .prepare<DatabaseUser, [string]>("SELECT * FROM users WHERE email = ?")
      .get(email)!;
    const user = { ...u, meta: JSON.parse(u.meta) };

    const space = this.db
      .prepare<
        DatabaseSpace & { role: string },
        [string, string]
      >("SELECT s.*, sm.role from spaces AS s LEFT JOIN space_members AS sm ON s.id = sm.space_id WHERE sm.user_id = ? AND s.id = ?")
      .get(user_id, space_id);

    return {
      user,
      space: new SpaceModel(this.db).convertDatabaseSpaceToSpace(space)!,
    };
  }
}
