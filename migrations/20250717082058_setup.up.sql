-- Add up migration script here
CREATE TABLE users(
id text NOT NULL PRIMARY KEY UNIQUE,
email text not null unique,
full_name TEXT,
avatar TEXT,
meta text default '{}',
email_verified_at TIMESTAMPZ
);

create TABLE spaces(
id text not null PRIMARY KEY UNIQUE,
name text not null,
space_type TEXT NOT NULL default 'institution',
space_size TEXT default 'startup',
invite_code TEXT
);

create table space_members(
space_id text not null,
user_id text not null,
role TEXT NOT NULL default 'member',
PRIMARY KEY (space_id, user_id)
);

create TABLE user_space_settings(
id text NOT NULL PRIMARY KEY
);
