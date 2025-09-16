import Database from "bun:sqlite";

type DatabaseForm = {
  id: string;
  space_id: string;
  is_default: 0 | 1;
  form_type: string;
  title: string;
  fields: string;
  created_at: string;
};

export type Form = Omit<DatabaseForm, "fields" | "is_default"> & {
  fields: Record<string, any>[];
  is_default: boolean;
};

export function getFormAppointmentStartTimeField(
  form: Form,
): string | undefined {
  const version = "1.0";
  switch (version) {
    default:
      const fields = form.fields;
      return fields.find((field) => field.name === "start_time")?.name;
  }
}

export function getFormAppointmentEndTimeField(form: Form): string | undefined {
  const version = "1.0";
  switch (version) {
    default:
      const fields = form.fields;
      return fields.find((field) => field.name === "end_time")?.name;
  }
}

export function getFormAppointmentStartDateField(
  form: Form,
): string | undefined {
  const version = "1.0";
  switch (version) {
    default:
      const fields = form.fields;
      return fields.find((field) => field.name === "date")?.name;
  }
}

export function getFormAppointmentAvatarField(form: Form): string | undefined {
  const version = "1.0";
  switch (version) {
    default:
      const fields = form.fields;
      return fields.find((field) => field.name === "avatar")?.name;
  }
}

export function getFormAppointmentFullNameField(
  form: Form,
): string | undefined {
  const version = "1.0";
  switch (version) {
    default:
      const fields = form.fields;
      return fields.find((field) => field.name === "full_name")?.name;
  }
}

export function getFormAppointmentTitleField(form: Form): string | undefined {
  const version = "1.0";
  switch (version) {
    default:
      const fields = form.fields;
      return fields.find((field) => field.name === "title")?.name;
  }
}

const convertDatabaseFormToForm = (form: DatabaseForm): Form => {
  return {
    ...form,
    is_default: !!form.is_default,
    fields: ((): Record<string, any>[] => {
      const fields = JSON.parse(form.fields ?? "[]") as Record<string, any>[];
      return fields.map((field) => ({
        ...field,
        is_required: field.is_required || false,
      }));
    })(),
  };
};

export class FormModel {
  constructor(private db: Database) {}

  insert_one(
    space_id: string,
    title: string,
    form_type: string,
    fields: Record<string, any>,
    is_default = 0,
  ): Form | null {
    const id = crypto.randomUUID();
    const result = this.db
      .prepare(
        "INSERT INTO space_forms(id, space_id, title, form_type, fields, is_default) VALUES (?,?,?,?,?,?)",
      )
      .run(id, space_id, title, form_type, JSON.stringify(fields), is_default);
    const form = this.db
      .prepare<DatabaseForm, [string]>("SELECT * FROM space_forms WHERE id = ?")
      .get(id);
    return form ? convertDatabaseFormToForm(form) : null;
  }

  create_with_template(
    space_id: string,
    template_id: string,
    title: string,
    form_type: string,
  ): Form | null {
    const fields =
      this.db
        .prepare<
          { fields: string },
          [string]
        >("SELECT fields FROM space_form_templates WHERE id = ?")
        .get(template_id)?.fields ?? "[]";

    const isDefault =
      (this.db
        .prepare<
          { count: number },
          [string, string]
        >("SELECT COUNT(id) as count FROM space_forms WHERE form_type = ? AND space_id = ?")
        .get(form_type, space_id)?.count ?? 0) == 0;

    const id = crypto.randomUUID();
    const result = this.db
      .prepare(
        "INSERT INTO space_forms(id, space_id, title, form_type, is_default, fields) VALUES (?,?,?,?,?,?)",
      )
      .run(id, space_id, title, form_type, isDefault, fields);

    const form = this.db
      .prepare<DatabaseForm, [string]>("SELECT * FROM space_forms WHERE id = ?")
      .get(id);
    return form ? convertDatabaseFormToForm(form) : null;
  }

  find_one(id: string): Form | null {
    const form = this.db
      .prepare<DatabaseForm, [string]>("SELECT * FROM space_forms WHERE id = ?")
      .get(id);
    return form ? convertDatabaseFormToForm(form) : null;
  }

  get_default(space_id: string, form_type: string): Form | null {
    let form = this.db
      .prepare<
        DatabaseForm,
        [string, string]
      >("SELECT * FROM space_forms WHERE space_id = ? AND form_type = ? AND is_default = 1")
      .get(space_id, form_type);

    if (!form) {
      form = this.db
        .prepare<
          DatabaseForm,
          [string, string]
        >("SELECT * FROM space_forms WHERE space_id = ? AND form_type = ?")
        .get(space_id, form_type);
      if (form) {
        // set as default
        this.db
          .prepare("UPDATE space_forms SET is_default = 1 WHERE id = ?")
          .run(form.id);
      } else if (!form) {
        // TODO: remember to add versioning to templates
        const formTemplate = this.db
          .prepare<
            DatabaseForm,
            [string]
          >("SELECT * FROM space_form_templates WHERE form_type = ?")
          .get(form_type);
        if (!formTemplate) return null;
        {
          const id = crypto.randomUUID();
          const result = this.db
            .prepare(
              "INSERT INTO space_forms(id, space_id, title, form_type, fields, is_default) VALUES (?,?,?,?,?,?)",
            )
            .run(
              id,
              space_id,
              `${form_type} default`,
              form_type,
              formTemplate!.fields,
              true,
            );

          form = this.db
            .prepare<
              DatabaseForm,
              [string]
            >("SELECT * FROM space_forms WHERE id = ?")
            .get(id);
        }
      }
    }

    console.log(convertDatabaseFormToForm(form!));
    return form ? convertDatabaseFormToForm(form) : null;
  }

  update_one(id: string, fields: Record<string, any>[]) {
    this.db
      .prepare("UPDATE space_forms SET fields = ? WHERE id = ?")
      .run(JSON.stringify(fields), id);
  }

  delete_one(id: string) {
    this.db.prepare("DELETE FROM space_forms WHERE id = ?").run(id);
  }

  set_as_default(id: string) {
    // Remove default
    this.db
      .prepare("UPDATE space_forms SET is_default = 0 WHERE is_default = 1")
      .run();
    // set new default
    this.db
      .prepare("UPDATE space_forms SET is_default = 1 WHERE id = ?")
      .run(id);
  }

  rename_form(id: string, title: string) {
    this.db
      .prepare("UPDATE space_forms SET title = ? WHERE id = ?")
      .run(title, id);
  }

  find_by_space(space_id: string): Form[] {
    const forms = this.db
      .prepare<
        DatabaseForm,
        [string]
      >("SELECT * FROM space_forms WHERE space_id = ?")
      .all(space_id);
    return forms.map((form) => convertDatabaseFormToForm(form));
  }

  find_by_type(form_type: string): Form[] {
    const forms = this.db
      .prepare<
        DatabaseForm,
        [string]
      >("SELECT * FROM space_forms WHERE form_type = ?")
      .all(form_type);
    return forms.map((form) => convertDatabaseFormToForm(form));
  }

  get_templates(form_type?: string | null) {
    let sql = "SELECT * FROM space_form_templates";
    const params = [];
    if (form_type) {
      sql += " WHERE form_type = ?";
      params.push(form_type);
    }

    const forms = this.db.prepare<DatabaseForm, any[]>(sql).all(...params);
    return forms.map((form) => ({
      ...form,
      fields: JSON.parse(form.fields) as Record<string, any>[],
    }));
  }
}
