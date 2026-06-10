-- Migration number: 0009    2026-06-09T06:45:00.000Z
-- Add production takt time to tooling master data

ALTER TABLE tooling ADD COLUMN takt_minutes REAL NOT NULL DEFAULT 0;
