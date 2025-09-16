import { test, expect } from "bun:test";
import { Database } from "bun:sqlite";
import { UserModel } from "./user";

function createTestDb(): Database {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password TEXT
    );
  `);
  return db;
}

test("insert_one() adds a new user", () => {
  const db = createTestDb();
  const model = new UserModel(db);

  model.insert_one("test@example.com", "secret");

  const user = model.find_one("test@example.com");
  expect(user).toBeObject();
  expect((user as Record<string, any>).email).toBe("test@example.com");
});

test("find_one() returns undefined for unknown email", () => {
  const db = createTestDb();
  const model = new UserModel(db);

  const user = model.find_one("nope@example.com");
  expect(user).toBeNull();
});
