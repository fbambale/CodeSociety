-- ============================================================
-- FIX: clients.created_at showing as 1/1/1970 (Unix epoch)
-- ============================================================
-- Run this in your Supabase SQL Editor (Database > SQL Editor)

-- 1. Ensure the column has a proper DEFAULT of now()
ALTER TABLE clients
  ALTER COLUMN created_at SET DEFAULT now();

-- 2. Fix any existing rows that were stored as epoch (timestamp 0)
--    These are rows where created_at is at or very close to 1970-01-01
UPDATE clients
SET created_at = now()
WHERE created_at IS NULL
   OR created_at < '2000-01-01 00:00:00+00';

-- 3. (Optional) Make the column NOT NULL so this can't happen again
-- ALTER TABLE clients ALTER COLUMN created_at SET NOT NULL;

-- Done! New clients will get the correct timestamp automatically.
-- Existing "1970" records are now reset to the current time.
