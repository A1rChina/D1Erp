-- Migration: Create grid_field_meta table for storing multidimensional table settings.
CREATE TABLE IF NOT EXISTS grid_field_meta (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  field_name TEXT NOT NULL,
  field_type TEXT NOT NULL,
  relation_table TEXT,
  relation_value_field TEXT,
  relation_label_field TEXT,
  options_json TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(table_name, field_name)
);
