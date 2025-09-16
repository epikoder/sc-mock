-- Add up migration script here
CREATE TABLE appointments (
  id text NOT NULL PRIMARY KEY UNIQUE,
  space_id TEXT NOT NULL REFERENCES spaces(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  avatar TEXT,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  start_time TIMESTAMP NOT NULL,
  end_time TIMESTAMP,
  status VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending, completed, rescheduled, expired, cancelled
  fields TEXT NOT NULL DEFAULT '{}',
  metadata TEXT NOT NULL DEFAULT '{}',
  clock_in TIMESTAMP,
  clock_out TIMESTAMP,
  clocked_in_by TEXT REFERENCES users(id),
  clocked_out_by TEXT REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
