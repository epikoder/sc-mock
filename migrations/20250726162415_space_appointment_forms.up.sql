-- Add up migration script here
CREATE TABLE space_forms (
id text NOT NULL PRIMARY KEY UNIQUE,
space_id TEXT NOT NULL,
is_default NOT NULL default 0,
form_type TEXT NOT NULL default 'appointment',
title TEXT,
fields TEXT,
created_at TIMESTAMPZ default CURRENT_TIMESTAMP
);

CREATE TABLE space_form_templates (
id text NOT NULL PRIMARY KEY UNIQUE,
form_type TEXT NOT NULL default 'appointment',
title TEXT,
fields TEXT NOT NULL default '[]',
created_at TIMESTAMPZ default CURRENT_TIMESTAMP
);

INSERT INTO space_form_templates (id, title, fields)
VALUES ('personal-simple-appointment', 'Personal Simple appointment', '[
  {
    "name": "avatar",
    "placeholder": "Visitor photo",
    "is_enabled": true,
    "title": "Photo",
    "field_type": "image",
    "is_immutable": false,
    "allow_delete": false,
    "is_required": false
  },
  {
    "name": "title",
    "placeholder": "Friendly visit",
    "is_enabled": true,
    "title": "Title",
    "field_type": "text",
    "is_immutable": true,
    "allow_delete": false,
    "is_required": true,
    "input_type": "text"
  },
  {
    "name": "full_name",
    "placeholder": "John Doe",
    "is_enabled": true,
    "title": "Full Name",
    "field_type": "text",
    "is_immutable": true,
    "allow_delete": false,
    "is_required": true,
    "input_type": "text"
  },
  {
    "name": "phone",
    "placeholder": "0906722XXXX",
    "is_enabled": true,
    "title": "Phone",
    "field_type": "text",
    "is_immutable": true,
    "allow_delete": false,
    "is_required": true,
    "input_type": "phone"
  },
  {
    "name": "dropdown",
    "placeholder": "Select floor",
    "is_enabled": true,
    "title": "Floor",
    "field_type": "dropDown",
    "is_immutable": false,
    "allow_delete": true,
    "is_required": true,
    "drop_down_items": ["Floor 1", "Floor 2", "Floor 3", "Floor 4", "Floor 5"]
  },
  {
    "name": "laptop",
    "placeholder": "Image of laptop",
    "is_enabled": true,
    "title": "Laptop",
    "field_type": "image",
    "is_immutable": false,
    "allow_delete": true,
    "is_required": false
  },
  {
    "name": "date",
    "placeholder": "Enter date",
    "is_enabled": true,
    "title": "Date",
    "field_type": "date",
    "is_immutable": true,
    "allow_delete": false,
    "is_required": true
  },
  {
    "name": "start_time",
    "placeholder": "Enter start time",
    "is_enabled": true,
    "title": "Start Time",
    "field_type": "time",
    "is_immutable": true,
    "allow_delete": false,
    "is_required": true
  },
  {
    "name": "end_time",
    "placeholder": "Enter end time",
    "is_enabled": true,
    "title": "End Time",
    "field_type": "time",
    "is_immutable": true,
    "allow_delete": false,
    "is_required": true
  },
  {
    "name": "check",
    "placeholder": "Terms and conditions",
    "is_enabled": true,
    "title": "Check",
    "field_type": "checkBox",
    "is_immutable": false,
    "allow_delete": true,
    "is_required": true
  }
]');
