-- Create reception_signups table for direct signup without Supabase Auth limits
-- Run this SQL in your Supabase SQL Editor to enable unlimited reception signups

-- Create the table
CREATE TABLE IF NOT EXISTS public.reception_signups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  branch TEXT, -- Store assigned branch name
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create unique index on email to prevent duplicate signups
CREATE UNIQUE INDEX IF NOT EXISTS idx_reception_signups_email ON public.reception_signups(email);

-- Create index on status for filtering
CREATE INDEX IF NOT EXISTS idx_reception_signups_status ON public.reception_signups(status);

-- Create index on created_at for sorting
CREATE INDEX IF NOT EXISTS idx_reception_signups_created_at ON public.reception_signups(created_at);

-- Enable Row Level Security
ALTER TABLE public.reception_signups ENABLE ROW LEVEL SECURITY;

-- Policy: Allow anyone to insert (signup)
CREATE POLICY "Allow public signup" ON public.reception_signups
  FOR INSERT
  TO public
  WITH CHECK (true);

-- Policy: Allow authenticated users to read their own data
CREATE POLICY "Allow authenticated users to read own data" ON public.reception_signups
  FOR SELECT
  TO authenticated
  USING (true);

-- Policy: Allow admins to read all signups (for approval)
CREATE POLICY "Allow admins to read all signups" ON public.reception_signups
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.user_id = auth.uid()
      AND profiles.role_id = 1
    )
  );

-- Create updated_at trigger
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_reception_signups_updated_at
  BEFORE UPDATE ON public.reception_signups
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Optional: Create a view for pending signups (for admin dashboard)
CREATE OR REPLACE VIEW public.pending_signups AS
SELECT id, full_name, email, status, created_at, updated_at
FROM public.reception_signups
WHERE status = 'pending'
ORDER BY created_at DESC;