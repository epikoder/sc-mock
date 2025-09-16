import Database from "bun:sqlite";
import {
	getFormAppointmentAvatarField,
	getFormAppointmentEndTimeField,
	getFormAppointmentFullNameField,
	getFormAppointmentStartDateField,
	getFormAppointmentStartTimeField,
	getFormAppointmentTitleField,
	type Form,
} from "./forms";

interface DatabaseAppointment {
	user_id: string;
	email: string;
	fields: string;
	avatar: string;
	metadata: string;
	clocked_in_by: string | null;
	clocked_out_by: string | null;
}

type SecurityInfo = {
	id: string;
	name: string;
};

type Appointment = Omit<
	DatabaseAppointment,
	"fields" | "metadata" | "clocked_in_by" | "clocked_out_by"
> & {
	host: {
		host_name: string;
		host_id: string;
	};
	fields: Record<string, any>[];
	metadata: Record<string, any>;
	clocked_in_by: SecurityInfo | null;
	clocked_out_by: SecurityInfo | null;
};

export class AppointmentModel {
	constructor(private db: Database) {}

	insert_one(
		space_id: string,
		user_id: string,
		form: Form,
		metadata: Record<string, any>,
	) {
		const dateField = getFormAppointmentStartDateField(form);
		const timeField = getFormAppointmentStartTimeField(form);
		const endTimeField = getFormAppointmentEndTimeField(form);
		const avatarField = getFormAppointmentAvatarField(form);
		const fullNameField = getFormAppointmentFullNameField(form);
		const titleField = getFormAppointmentTitleField(form);
		const phoneField = "phone";

		if (
			!dateField ||
			!timeField ||
			!endTimeField ||
			!avatarField ||
			!fullNameField ||
			!titleField ||
			!phoneField
		) {
			throw new Error("Invalid form fields");
		}

		const id = crypto.randomUUID();
		const date = metadata[dateField];
		const time = metadata[timeField];
		const _endTime = metadata[endTimeField];
		const avatar = metadata[avatarField];
		const fullName = metadata[fullNameField];
		const title = metadata[titleField];
		const phone = metadata[phoneField];

		if (!date || !time || !_endTime || !fullName || !title || !phone) {
			throw new Error("Missing required fields");
		}
		const avatarFormField = form.fields.find(
			(field) => field.name === avatarField,
		)!;
		if (!avatarFormField.is_required && !avatar) {
			throw new Error(`${avatarFormField.title} field is required`);
		}

		const startTime = AppointmentModel.combineTimeWithDate(date, time);
		const endTime = AppointmentModel.combineTimeWithDate(date, _endTime);

		const cleanedMetadata = Object.fromEntries(
			Object.entries(metadata).filter(
				([key]) =>
					key !== dateField &&
					key !== timeField &&
					key !== endTimeField &&
					key !== fullNameField &&
					key !== avatarField &&
					key !== titleField &&
					key !== phoneField,
			),
		);

		const result = this.db
			.prepare(
				"INSERT INTO appointments (id, space_id, user_id, title, phone, avatar, full_name, start_time, end_time, fields, metadata) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
			)
			.run(
				id,
				space_id,
				user_id,
				title,
				phone,
				avatar,
				fullName,
				startTime.toISOString(),
				endTime.toISOString(),
				JSON.stringify(form.fields),
				JSON.stringify(cleanedMetadata),
			);
		if (result.changes !== 1) {
			throw new Error("Failed to create appointment");
		}
	}

	static combineTimeWithDate(date: string | Date, time: string): Date {
		const d = new Date(date);
		const [hourStr, minuteStr] = time.split(":");

		const hour = parseInt(hourStr!, 10);
		const minute = parseInt(minuteStr!, 10);

		d.setHours(hour, minute, 0, 0); // Set time
		return d;
	}

	find_one(
		user_id: string,
		space_id: string,
		appointment_id: string,
		has_wide_search_priviledge = false,
	): Appointment | null {
		if (has_wide_search_priviledge) {
			const row = this.db
				.prepare<DatabaseAppointment, [string, string]>(
					`SELECT * FROM appointments
    WHERE space_id = ? AND id = ?`,
				)
				.get(space_id, appointment_id);
			return row ? this.convertDatabaseAppointmentToAppointment(row) : null;
		} else {
			const row = this.db
				.prepare<DatabaseAppointment, [string, string, string]>(
					`SELECT * FROM appointments
    WHERE user_id = ? AND space_id = ? AND id = ?`,
				)
				.get(user_id, space_id, appointment_id);
			return row ? this.convertDatabaseAppointmentToAppointment(row) : null;
		}
	}

	find_many(
		user_id: string,
		space_id: string,
		start_time?: string,
		status?: string[],
		end_time?: string,
	): Appointment[] {
		const user = this.db
			.prepare<
				{ meta: string; email: string },
				[string]
			>("SELECT meta,email FROM users WHERE id = ?")
			.get(user_id);
		if (!user?.meta) throw new Error("User not found");

		const host_name =
			(JSON.parse(user.meta) as Record<string, any>).full_name ?? user.email;

		let sql = `SELECT * FROM appointments WHERE user_id = ? AND space_id = ?`;
		let params = [user_id, space_id];
		if (status) {
			sql += `  AND status IN (?)`;
			params.push(status.join(", "));
		}

		if (start_time) {
			sql += ` AND start_time >= ?`;
			params.push(start_time);
		}

		if (end_time) {
			sql += ` AND start_time <= ?`;
			params.push(end_time);
		}

		const result = this.db
			.prepare<DatabaseAppointment, any[]>(sql)
			.all(...params);

		console.log(sql, ...params);

		return result.map((row) =>
			this.convertDatabaseAppointmentToAppointment(row),
		);
	}

	find_many_by_security(space_id: string) {
		const LIMIT = 20;
		const spaces = this.db
			.prepare<DatabaseAppointment, [string, number]>(
				`
        SELECT * FROM appointments
        WHERE space_id = ? AND clock_in NOT NULL
        ORDER BY start_time DESC
        LIMIT ?
      `,
			)
			.all(space_id, LIMIT);

		const { _count: visitor_count } = this.db
			.prepare<{ _count: number }, [string]>(
				`
        SELECT COUNT(id) as _count FROM appointments
        WHERE space_id = ? AND ((clock_in NOT NULL AND status = 'pending') OR status = 'completed')
      `,
			)
			.get(space_id)!;
		const { _count: expected_count } = this.db
			.prepare<{ _count: number }, [string, string]>(
				`
        SELECT COUNT(id) as _count FROM appointments
        WHERE space_id = ? AND clock_in IS NULL AND status = 'pending' AND start_time > ?
      `,
			)
			.get(space_id, new Date().toISOString())!;
		const appointments = spaces.map((row) =>
			this.convertDatabaseAppointmentToAppointment(row),
		);
		return { appointments, expected: expected_count, visitors: visitor_count };
	}

	find_many_grouped(
		user_id: string,
		space_id: string,
		start_time?: string,
		search?: string | null,
		has_wide_search_priviledge = false,
	): Appointment[] {
		{
			// set expired
			const date = new Date(new Date().getTime() + 1000 * 60 * 15);
			this.db
				.prepare(
					"UPDATE appointments SET status = 'expired' WHERE end_time < ? AND status = 'pending'",
				)
				.run(date.toISOString());
		}

		if (search) {
			if (has_wide_search_priviledge) {
				const rows = this.db
					.prepare<DatabaseAppointment, [string, string]>(
						`SELECT * FROM appointments
      WHERE space_id = ? AND phone LIKE ?
      ORDER BY start_time DESC`,
					)
					.all(space_id, `${search}%`);
				return rows.map((row) =>
					this.convertDatabaseAppointmentToAppointment(row),
				);
			} else {
				const rows = this.db
					.prepare<DatabaseAppointment, [string, string, string]>(
						`SELECT * FROM appointments
      WHERE user_id = ? AND space_id = ? AND phone LIKE ?
      ORDER BY start_time DESC`,
					)
					.all(user_id, space_id, `${search}%`);
				return rows.map((row) =>
					this.convertDatabaseAppointmentToAppointment(row),
				);
			}
		}

		const LIMIT = 20;
		const now = new Date();

		const startOfDay = (d: Date) => {
			const x = new Date(d);
			x.setHours(0, 0, 0, 0);
			return x;
		};
		const endOfDay = (d: Date) => {
			const x = new Date(d);
			x.setHours(23, 59, 59, 999);
			return x;
		};

		const sDate = start_time ? new Date(start_time) : now;
		const dayStart = startOfDay(sDate);
		const dayEnd = endOfDay(sDate);

		const queries: { label: string; sql: string; params: any[] }[] = [];

		// 1) Completed
		queries.push({
			label: "completed",
			sql: `
        SELECT * FROM appointments
        WHERE user_id = ? AND space_id = ? AND status = 'completed'
        ORDER BY start_time DESC
        LIMIT ?
      `,
			params: [user_id, space_id, LIMIT],
		});

		// 2) Pending + Rescheduled (NO LIMIT)
		queries.push({
			label: "pending_rescheduled",
			sql: `
        SELECT * FROM appointments
        WHERE user_id = ? AND space_id = ? AND status IN ('pending','rescheduled')
        AND start_time BETWEEN ? AND ?
        ORDER BY start_time ASC
      `,
			params: [user_id, space_id, dayStart.toISOString(), dayEnd.toISOString()],
		});

		// 3) Expired
		const prevDay = new Date(dayStart);
		prevDay.setDate(prevDay.getDate() - 3);
		queries.push({
			label: "expired",
			sql: `
        SELECT * FROM appointments
        WHERE user_id = ? AND space_id = ? AND status = 'expired'
        AND start_time BETWEEN ? AND ?
        ORDER BY start_time DESC
        LIMIT ?
      `,
			params: [
				user_id,
				space_id,
				startOfDay(prevDay).toISOString(),
				dayEnd.toISOString(),
				LIMIT,
			],
		});

		// 4) Cancelled
		queries.push({
			label: "cancelled",
			sql: `
        SELECT * FROM appointments
        WHERE user_id = ? AND space_id = ? AND status = 'cancelled'
        ORDER BY start_time DESC
        LIMIT ?
      `,
			params: [user_id, space_id, LIMIT],
		});

		// Run them one by one and merge
		let results: DatabaseAppointment[] = [];
		for (const q of queries) {
			const rows = this.db
				.prepare<DatabaseAppointment, any[]>(q.sql)
				.all(...q.params);
			results.push(...rows);
		}

		return results.map((row) =>
			this.convertDatabaseAppointmentToAppointment(row),
		);
	}

	update_one(appointment_id: string, metadata: Record<string, any>) {
		this.db
			.prepare("UPDATE appointments SET metadata = ? WHERE id = ?")
			.run(JSON.stringify(metadata), appointment_id);
	}

	private convertDatabaseAppointmentToAppointment(
		row: DatabaseAppointment,
	): Appointment {
		return {
			...row,
			host: {
				host_id: row.user_id,
				host_name: this.getHostName(row.user_id),
			},
			fields: JSON.parse(row.fields),
			metadata: JSON.parse(row.metadata),
			clocked_in_by: this.getSecurityInfo(row.clocked_in_by),
			clocked_out_by: this.getSecurityInfo(row.clocked_out_by),
		};
	}

	private getSecurityInfo(id?: string | null): SecurityInfo | null {
		if (!id) return null;

		const user = this.db
			.prepare<
				{ id: string; full_name: string },
				[string]
			>("SELECT id, full_name FROM users WHERE id = ?")
			.get(id);
		return user ? { id: user.id, name: user.full_name } : null;
	}

	private getHostName(user_id: string): string {
		const user = this.db
			.prepare<
				{ meta: string; email: string },
				[string]
			>("SELECT meta,email FROM users WHERE id = ?")
			.get(user_id);
		if (!user) return "";
		return (JSON.parse(user.meta).full_name ?? user.email) || "";
	}
}
