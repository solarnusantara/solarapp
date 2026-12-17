-- Migration 002: Role-based access control for Sonus Studio (studio_users)
-- Adds `role` column ('admin' | 'engineer' | 'user') and promotes farros.alfatih@gmail.com to admin.

ALTER TABLE studio_users
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';

UPDATE studio_users
SET role = 'admin'
WHERE lower(email) = 'farros.alfatih@gmail.com';
