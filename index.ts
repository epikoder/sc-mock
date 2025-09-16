import express, { json } from "express";
import { createServer as createViteServer } from "vite";
import helmet from "helmet";
import cors from "cors";
import morgan from "morgan";
import { ApiResponse } from "./utils/api";
import { isEmailValid } from "./utils/validator";
import { UserModel } from "./models/user";
import { database } from "./utils/database";
import { SpaceModel } from "./models/space";
import { FormModel } from "./models/forms";
import { AppointmentModel } from "./models/appointment";
import fs from "fs";
import path from "path";
import multer from "multer";
import { cache } from "./utils/cache";
import {
	base64Encode,
	encodeAes,
	generateUniqueString,
	Hash,
} from "./utils/crypto";
import Carbon from "./utils/carbon";
import transporter from "./utils/mail";
import SpaceInvite from "./models/invite";
import * as jose from "jose";
import { decode } from "querystring";
const storage = multer.diskStorage({
	destination: "uploads/",
	filename: (req, file, cb) => {
		const uniqueName =
			Date.now().toString(36) + Math.random().toString(36).slice(2);
		const ext = ".jpg"; // preserves ".jpg", ".png", etc.
		cb(null, uniqueName + ext);
	},
});
const upload = multer({ storage });

const app = express();
app.use(helmet());
app.use(cors());
app.use(morgan("dev"));
app.use(json({ limit: "20mb" }));

let HOST =
	process.env.NODE_ENV == "development"
		? "localhost"
		: (process.env.HOST ?? "0.0.0.0");
let PORT = (process.env.PORT as number | undefined) ?? 5801;
const ROOT_DIR = path.resolve(
	process.env.ROOT_DIR ?? path.join(__dirname, "public"),
);

// data models
const user_model = new UserModel(database);
const space_model = new SpaceModel(database);
const form_model = new FormModel(database);
const appointment_model = new AppointmentModel(database);
const invite_model = new SpaceInvite(database);

//
const uploadImage = app.post(
	"/image/upload",
	upload.single("image"),
	(req, res) => {
		if (!req.file) {
			return res.json(
				ApiResponse.failed({
					name: "BadRequest",
					message: "image is required",
				}).build(),
			);
		}

		res.json(ApiResponse.success(req.file.filename).build());
	},
);
//
app.use(
	express.static(ROOT_DIR, {
		index: false,
		dotfiles: "deny",
		etag: true,
		maxAge: "1h",
		setHeaders(res, filePath) {
			// Basic caching (tune as needed)
			if (
				/\.(?:css|js|png|jpg|jpeg|gif|svg|webp|mp4|mp3|ogg|wav)$/.test(filePath)
			) {
				res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
			}
		},
	}),
);
//

const register = app.post("/auth/register", (req, res) => {
	const { email, password, full_name } = req.body;
	if (!email || !password || !full_name) {
		return res.json(
			ApiResponse.failed({
				name: "BadRequest",
				message: !email
					? "email is required"
					: !password
						? "password is required"
						: !full_name
							? "full name is required"
							: "form is invalid",
			}).build(),
		);
	}

	user_model.insert_one(email, password);

	res.json(ApiResponse.success().build());
});

const authMethod = app.get("/auth/login", (req, res) => {
	const email =
		new URL(
			`http://${process.env.HOST ?? "localhost"}${req.url}`,
		).searchParams.get("email") ?? "";
	const u = user_model.find_one(email);
	if (u) {
		return res.json(ApiResponse.success("Credentials").build());
	}

	const invite = invite_model.find_one(email);
	if (invite) {
		return res.json(ApiResponse.success("Invite").build());
	}

	return res.json(ApiResponse.success("None").build());
});

const login = app.post("/auth/login", (req, res) => {
	const { email, password } = req.body;
	if (!isEmailValid(email)) {
		return res.json(
			ApiResponse.failed({
				name: "BadRequest",
				message: "Email address is invalid",
			}).build(),
		);
	}

	if (!password || (password as string).length < 4) {
		return res.json(
			ApiResponse.failed({
				name: "BadRequest",
				message: !password ? "Password is invalid" : "password is too short",
			}).build(),
		);
	}
	const u = user_model.find_one(email);

	if (!u) {
		return res.json(
			ApiResponse.failed({
				name: "UserNotFound",
				message: "Invalid username or password",
			}).build(),
		);
	}

	if (!u.email_verified_at) {
		return res.json(
			ApiResponse.success({
				code: "EmailVerificationRequired",
			}).build(),
		);
	}

	if (!Hash.verify(password, u.meta["password"])) {
		return res.json(
			ApiResponse.failed({
				name: "NotFound",
				message: "Invalid username or password",
			}).build(),
		);
	}

	const memberSpace = space_model.member_space(u.id);
	res.json(
		ApiResponse.success({
			user: u,
			spaces: memberSpace,
			tokens: {
				access_token: u.email,
				refresh_token: u.email,
			},
			code: memberSpace.length == 0 ? "AccountSetupRequired" : null,
		}).build(),
	);
});

const refreshToken = app.post("/auth/refresh", (req, res) => {
	res.json(
		ApiResponse.success({
			access_token: "new_access",
			refresh_token: "new_refresh",
		}).build(),
	);
});

const getUser = app.get("/auth/user", (req, res) => {
	const acces_token = req.headers.authorization?.split(" ")?.at(1);
	if (!acces_token) {
		return res.json(
			ApiResponse.failed({
				name: "Unauthorized",
				message: "Unauthorized",
				code: "401",
			}).build(),
		);
	}

	const u = user_model.find_one(acces_token);
	if (!u) {
		return res.json(
			ApiResponse.failed({
				name: "Unauthorized",
				message: "Unauthorized",
				code: "401",
			}).build(),
		);
	}

	if (!u.email_verified_at) {
		return res.json(
			ApiResponse.success({
				code: "EmailVerificationRequired",
			}).build(),
		);
	}

	const memberSpace = space_model.member_space(u.id);
	res.json(
		ApiResponse.success({
			user: u,
			spaces: memberSpace,
			tokens: {
				access_token: u.email,
				refresh_token: u.email,
			},
			...(memberSpace.length > 0 ? {} : { code: "AccountSetupRequired" }),
		}).build(),
	);
});

const requestEmailVerification = app.get("/email-verification", (req, res) => {
	const email = new URL(`http://localhost${req.url}`).searchParams.get("email");
	if (!email) {
		return res.json(
			ApiResponse.failed({
				name: "BadRequest",
				message: "Email address is required",
			}).build(),
		);
	}

	res.json(ApiResponse.success().build());
});

const verifyEmail = app.post("/email-verification", (req, res) => {
	const { email, token } = req.body as { email: string; token: string };

	if (!email || !token) {
		return res.json(
			ApiResponse.failed({
				name: "BadRequest",
				message: "Token is invalid",
			}).build(),
		);
	}

	const [u, ok] = user_model.verifyEmail(email);
	if (!ok || !u) {
		return res.json(
			ApiResponse.failed({
				name: "UserNotFound",
				message: "User is not found",
			}).build(),
		);
	}

	const memberSpace = space_model.member_space(u.id);
	return res.json(
		ApiResponse.success({
			user: u,
			spaces: memberSpace,
			tokens: {
				access_token: u.email,
				refresh_token: u.email,
			},
			code: memberSpace.length == 0 ? "AccountSetupRequired" : null,
		}).build(),
	);
});

const setupOrganisation = app.post(
	"/account/setup-organisation",
	(req, res) => {
		const acces_token = req.headers.authorization?.split(" ")?.at(1);
		if (!acces_token) {
			return res.json(
				ApiResponse.failed({
					name: "Unauthorized",
					message: "Unauthorized",
					code: "401",
				}).build(),
			);
		}

		const { name, country, state, size, space_type } = req.body as {
			name: string;
			country: string;
			state: string;
			size: string;
			space_type: string;
		};
		const u = user_model.find_one(acces_token)!;

		const member_space = space_model.insert_one(u.id, name, space_type, size);
		if (!member_space) {
			console.error("failed creating space");
			return res.json(
				ApiResponse.failed({
					name: "InternalServerError",
					message: "Something went wrong",
					code: "500",
				}).build(),
			);
		}

		// set default form
		const formTemplate = form_model.get_templates("appointment");
		if (formTemplate.length > 0) {
			form_model.insert_one(
				member_space.id,
				"Appointment Default",
				"appointment",
				formTemplate[0]!.fields,
				1,
			);
		}

		res.json(ApiResponse.success(member_space).build());
	},
);

const getFormDefault = app.get("/spaces/:id/forms/:form_type", (req, res) => {
	const form_type = req.params.form_type;
	const space_id = req.params.id;

	const form = form_model.get_default(space_id, form_type);
	if (!form) {
		return res.json(
			ApiResponse.failed({
				name: "NoFormProvided",
				message: "No Form provided, Contact your workspace administrator",
			}).build(),
		);
	}
	res.json(ApiResponse.success(form).build());
});

const getForms = app.get("/spaces/:id/forms", (req, res) => {
	const url = new URL(`http://localhost/${req.url}`);
	const space_id = req.params.id;
	const form_type = url.searchParams.get("type");

	if (!form_type) {
		return res.json(
			ApiResponse.success(form_model.find_by_space(space_id)).build(),
		);
	}

	const forms = form_model.find_by_type(form_type);
	res.json(ApiResponse.success(forms).build());
});

const getFormById = app.get("/spaces/forms/:id", (req, res) => {
	const form_id = req.params.id;

	const form = form_model.find_one(form_id);
	if (!form) {
		return res.json(
			ApiResponse.failed({
				name: "NotFound",
				message: "Form not found",
			}).build(),
		);
	}

	res.json(ApiResponse.success(form).build());
});

const createForm = app.post("/spaces/:id/forms", async (req, res) => {
	const space_id = req.params.id;
	const { title, template_id, form_type } = req.body;

	const form = form_model.create_with_template(
		space_id,
		template_id,
		title,
		form_type,
	);

	if (!form) {
		return res.json(
			ApiResponse.failed({
				name: "InternalServerError",
				message: "Something went wrong",
			}).build(),
		);
	}

	res.json(ApiResponse.success().build());
});

const deleteFormById = app.delete("/spaces/forms/:id", (req, res) => {
	const form_id = req.params.id;

	const form = form_model.delete_one(form_id);

	res.json(ApiResponse.success().build());
});

const updateFormById = app.put("/spaces/forms/:id", (req, res) => {
	const form_id = req.params.id;
	const { fields } = req.body;

	const form = form_model.update_one(form_id, fields ?? []);

	res.json(ApiResponse.success(form).build());
});

const patchForm = app.patch("/spaces/forms/:id", (req, res) => {
	const form_id = req.params.id;
	const url = new URL(`http://localhost/${req.url}`);
	const action = url.searchParams.get("action");
	switch (action) {
		case "rename": {
			const { title } = req.body;
			if (title) {
				form_model.rename_form(form_id, title);
			}
			break;
		}
		default:
			form_model.set_as_default(form_id);
	}

	res.json(ApiResponse.success().build());
});

/// Appointments
const createAppointment = app.post("/spaces/:id/appointments", (req, res) => {
	const [, email] = req.headers.authorization!.split(" ");
	const user = user_model.find_one(email!);
	if (!user) {
		return res.json(
			ApiResponse.failed({
				name: "Unauthorized",
				message: "Unauthorized",
			}).build(),
		);
	}

	const space_id = req.params.id;
	const { form_id, metadata } = req.body;
	const form = form_model.find_one(form_id);
	if (!form) {
		return res.json(
			ApiResponse.failed({
				name: "NotFound",
				message: "Form not found",
			}).build(),
		);
	}

	for (const field of form.fields) {
		if (field["field_type"] == "image" && metadata[field.name]) {
			if (!fs.existsSync("uploads/" + metadata[field.name])) {
				return res.json(
					ApiResponse.failed({
						name: "BadRequest",
						message: "Image not found",
					}).build(),
				);
			}

			const filename = "appointment-contents/" + metadata[field.name];
			fs.copyFileSync("uploads/" + metadata[field.name], "public/" + filename);
			metadata[field.name] = filename;
		}
	}

	try {
		appointment_model.insert_one(space_id, user.id, form, metadata);
	} catch (err) {
		return res.json(
			ApiResponse.failed({
				name: "InternalServerError",
				message: (err as Error).message,
			}).build(),
		);
	}

	res.json(ApiResponse.success().build());
});

const appointments = app.get("/spaces/:id/appointments", (req, res) => {
	const [, email] = req.headers.authorization!.split(" ");
	const user = user_model.find_one(email!);

	const url = new URL(`http://localhost/${req.url}`);
	const dateString = url.searchParams.get("date");
	const search = url.searchParams.get("search");

	let date: Date | undefined;
	try {
		if (dateString) {
			date = new Date(dateString);
		}
	} catch (err) {
		console.log(err);
	}

	if (!user) {
		return res.json(
			ApiResponse.failed({
				name: "Unauthorized",
				message: "Unauthorized",
			}).build(),
		);
	}

	const space_id = req.params.id;
	const member = space_model.member_space_role(user.id, space_id);
	if (!member) {
		return res.json(
			ApiResponse.failed({
				name: "AccessDenied",
				message: "You don't have sufficient permission to view this resource",
			}).build(),
		);
	}

	const appointments = appointment_model.find_many_grouped(
		user.id,
		space_id,
		date?.toISOString(),
		search,
		member.role == "security",
	);

	res.json(ApiResponse.success(appointments).build());
});

const appointmentSecurityClockedIn = app.get(
	"/spaces/:id/appointments-security",
	(req, res) => {
		const [, email] = req.headers.authorization!.split(" ");
		const user = user_model.find_one(email!);

		const url = new URL(`http://localhost/${req.url}`);
		const dateString = url.searchParams.get("date");
		const search = url.searchParams.get("search");

		let date: Date | undefined;
		try {
			if (dateString) {
				date = new Date(dateString);
			}
		} catch (err) {
			console.log(err);
		}

		if (!user) {
			return res.json(
				ApiResponse.failed({
					name: "Unauthorized",
					message: "Unauthorized",
				}).build(),
			);
		}

		const space_id = req.params.id;
		const member = space_model.member_space_role(user.id, space_id);
		if (!member) {
			return res.json(
				ApiResponse.failed({
					name: "AccessDenied",
					message: "You don't have sufficient permission to view this resource",
				}).build(),
			);
		}

		const { appointments, visitors, expected } =
			appointment_model.find_many_by_security(space_id);
		console.log(visitors, expected);
		res.json(ApiResponse.success({ appointments, visitors, expected }).build());
	},
);

const appointment = app.get(
	"/spaces/:id/appointments/:appointment_id",
	(req, res) => {
		const [, email] = req.headers.authorization!.split(" ");
		const user = user_model.find_one(email!);

		if (!user) {
			return res.json(
				ApiResponse.failed({
					name: "Unauthorized",
					message: "Unauthorized",
				}).build(),
			);
		}

		const space_id = req.params.id;
		const member = space_model.member_space_role(user.id, space_id);
		if (!member) {
			return res.json(
				ApiResponse.failed({
					name: "AccessDenied",
					message: "You don't have sufficient permission to view this resource",
				}).build(),
			);
		}

		const appointment_id = req.params.appointment_id;
		const appointment = appointment_model.find_one(
			user.id,
			space_id,
			appointment_id,
			member.role == "security",
		);

		if (!appointment) {
			return res.json(
				ApiResponse.failed({
					name: "NotFound",
					message: "Appointment not found",
				}).build(),
			);
		}

		res.json(ApiResponse.success(appointment).build());
	},
);

const appointmentUpdate = app.post(
	"/spaces/:id/appointments/:appointment_id",
	(req, res) => {
		const [, email] = req.headers.authorization!.split(" ");
		const user = user_model.find_one(email!);

		if (!user) {
			return res.json(
				ApiResponse.failed({
					name: "Unauthorized",
					message: "Unauthorized",
				}).build(),
			);
		}

		const space_id = req.params.id;
		const member = space_model.member_space_role(user.id, space_id);
		if (!member) {
			return res.json(
				ApiResponse.failed({
					name: "AccessDenied",
					message: "You don't have sufficient permission to view this resource",
				}).build(),
			);
		}

		const appointment_id = req.params.appointment_id;
		const appointment = appointment_model.find_one(
			user.id,
			space_id,
			appointment_id,
			member.role == "security",
		);

		if (!appointment) {
			return res.json(
				ApiResponse.failed({
					name: "NotFound",
					message: "Appointment not found",
				}).build(),
			);
		}

		if (member.role == "security" || appointment.user_id == user.id) {
			try {
				let sql = `UPDATE appointments SET `;
				const params = [];
				for (const [key, val] of Object.entries(
					req.body as Record<string, any>,
				)) {
					sql += (params.length > 0 ? "," : "") + ` ${key} = ? `;
					params.push(val);
				}
				sql += `WHERE id = ?`;
				params.push(appointment_id);
				console.log(sql, ...params);
				database.prepare(sql).run(...params);
			} catch (err) {
				console.error(err);
			}
		}

		res.json(ApiResponse.success().build());
	},
);

const appointmentUpdateMeta = app.put(
	"/spaces/:id/appointments/:appointment_id",
	(req, res) => {
		const [, email] = req.headers.authorization!.split(" ");
		const user = user_model.find_one(email!);

		if (!user) {
			return res.json(
				ApiResponse.failed({
					name: "Unauthorized",
					message: "Unauthorized",
				}).build(),
			);
		}

		const space_id = req.params.id;
		const appointment_id = req.params.appointment_id;
		const appointment = appointment_model.find_one(
			user.id,
			space_id,
			appointment_id,
		);

		if (!appointment) {
			return res.json(
				ApiResponse.failed({
					name: "NotFound",
					message: "Appointment not found",
				}).build(),
			);
		}

		const metadata: Record<string, any> = appointment.metadata;
		for (const field of appointment.fields) {
			if (Object.hasOwn(req.body, field.name)) {
				if (field.field_type == "image") {
					metadata[field.name] = "appointment-contents/" + req.body[field.name];
					fs.copyFileSync(
						"uploads/" + req.body[field.name],
						"public/" + metadata[field.name],
					);
				} else {
					metadata[field.name] = req.body[field.name];
				}
			}
		}
		appointment_model.update_one(appointment_id, metadata);

		res.json(ApiResponse.success().build());
	},
);

const inviteUser = app.post("/spaces/:id/invite", (req, res) => {
	const space_id = req.params.id;
	const { email, role } = req.body;
	if (!email || !role) {
		return res.json(
			ApiResponse.failed({
				name: "BadRequest",
				message: "Email and role are required",
			}).build(),
		);
	}

	const space = space_model.find_one(space_id);
	if (!space) {
		return res.json(
			ApiResponse.failed({
				name: "NotFound",
				message: "Space not found",
			}).build(),
		);
	}

	try {
		invite_model.create_one(space_id, email, role);
	} catch (error) {
		return res.json(
			ApiResponse.failed({
				name: "InternalServerError",
				message: (error as Error).message,
			}).build(),
		);
	}

	transporter
		.sendMail({
			to: email,
			subject: `Invitation to join ${space.name}`,
			html: `
      <div>You have been invited to join space ${space.name} as ${role}</div>
    <div>Open ScheduleMe and create your account to continue</div>
    `,
		})
		.then((result) => {
			console.log(result.messageId);
		})
		.catch((err) => {
			console.error(err);
		});

	res.json(ApiResponse.success().build());
});

const getInvite = app.get("/invites/:email", async (req, res) => {
	const email = req.params.email;

	const invite = invite_model.find_one(email!);
	if (!invite) {
		return res.json(
			ApiResponse.failed({
				name: "NotFound",
				message: "Invite not found",
			}).build(),
		);
	}

	res.json(ApiResponse.success(invite).build());
});

const setupUserViaInvite = app.post("/invites/:email", async (req, res) => {
	const email = req.params.email;

	const invite = invite_model.find_one(email!);
	if (!invite) {
		return res.json(
			ApiResponse.failed({
				name: "NotFound",
				message: "Invite not found",
			}).build(),
		);
	}

	const { full_name, password } = req.body;
	try {
		const { user, space } = invite_model.setup_user_for_space(
			invite.space_id,
			email,
			full_name,
			invite.role,
			password,
		);

		res.json(
			ApiResponse.success({
				user,
				spaces: [space],
				tokens: {
					access_token: user.email,
					refresh_token: user.email,
				},
			}).build(),
		);
	} catch (err) {
		res.json(
			ApiResponse.failed({
				name: "InternalError",
				message: (err as Error).message,
			}).build(),
		);
	}
});

const inviteCode = app.patch("/spaces/:id/invite", async (req, res) => {
	const url = new URL(`http://localhost/${req.url}`);
	const space_id = req.params.id;

	// time in minutes
	const time = parseInt(url.searchParams.get("time") ?? "60");
	const users = url.searchParams.get("users");
	const data = base64Encode(`${space_id}.${time}.${users}`);

	const invite_code = await generateUniqueString();
	await cache.set(invite_code, data, {
		EX: new Carbon().addMinute(time).getTime(),
	});

	space_model.update_invite_code(invite_code);
	res.json(ApiResponse.success(invite_code).build());
});

const getFormTemplates = app.get("/form-templates", (req, res) => {
	const url = new URL(`http://localhost/${req.url}`);
	const form_type = url.searchParams.get("type");

	const forms = form_model.get_templates(form_type);
	res.json(ApiResponse.success(forms).build());
});

console.log(`Server started on: http://${HOST}:${PORT}`);
app.listen(PORT, HOST, (ev) => {});
