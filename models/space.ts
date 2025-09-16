import Database from "bun:sqlite";

export type DatabaseSpace = {
	id: string;
	name: string;
	space_type: string;
	space_size: string;
	invite_code: string;
};

export type Space = DatabaseSpace & {
	settings: Record<string, any>;
};

export type SpaceMember = Space & { role: string };

export class SpaceModel {
	constructor(private db: Database) {}

	convertDatabaseSpaceToSpace(
		s?: (DatabaseSpace & { role: string }) | null,
	): SpaceMember | null {
		if (!s) return null;
		const { ...rest } = s;
		return {
			...rest,
			settings: this.get_settings(rest.id),
		};
	}

	find_one(id: string): DatabaseSpace | null {
		const space = this.db
			.prepare<DatabaseSpace, [string]>("SELECT * FROM spaces WHERE id = ?")
			.get(id);

		return space;
	}

	insert_one(
		user_id: string,
		name: string,
		space_type: string,
		space_size: string,
	) {
		const id = crypto.randomUUID();

		this.db
			.prepare(
				"INSERT INTO spaces(id, name, space_type, space_size) VALUES (?, ?, ?, ?) RETURNING *",
			)
			.run(id, name, space_type, space_size);

		this.add_member(id, user_id, "owner");
		return this.db
			.prepare<
				SpaceMember,
				[string, string]
			>("SELECT s.*, sm.role from spaces AS s LEFT JOIN space_members AS sm ON s.id = sm.space_id WHERE sm.user_id = ? AND s.id = ?")
			.get(user_id, id);
	}

	add_member(space_id: string, user_id: string, role = "member") {
		this.db
			.prepare(
				"INSERT INTO space_members(space_id, user_id, role) VALUES (?, ?, ?)",
			)
			.run(space_id, user_id, role);
	}

	member_space(member_id: string): SpaceMember[] {
		const spaces = this.db
			.prepare<
				DatabaseSpace & { role: string },
				[string]
			>("SELECT s.*, sm.role from spaces AS s LEFT JOIN space_members AS sm ON s.id = sm.space_id WHERE sm.user_id = ?")
			.all(member_id);

		return spaces.map((space) => this.convertDatabaseSpaceToSpace(space)!);
	}

	member_space_role(user_id: string, space_id: string): SpaceMember | null {
		const space = this.db
			.prepare<
				DatabaseSpace & { role: string },
				[string, string]
			>("SELECT s.*, sm.role from spaces AS s LEFT JOIN space_members AS sm ON s.id = sm.space_id WHERE sm.user_id = ? AND s.id = ?")
			.get(user_id, space_id);

		return space ? this.convertDatabaseSpaceToSpace(space) : null;
	}

	update_invite_code(invite_code: string) {
		this.db.prepare("UPDATE spaces SET invite_code = ?").run(invite_code);
	}

	get_settings(space_id: string): Record<string, any> {
		const settings = this.db
			.prepare<
				{ key: string; value: string },
				[string]
			>("SELECT * FROM space_settings WHERE space_id = ?")
			.all(space_id);

		return settings.reduce(
			(acc, setting) => {
				acc[setting.key] = setting.value;
				return acc;
			},
			{} as Record<string, any>,
		);
	}
}
