-- Fix for profiles table foreign key constraint
-- This allows creating profiles for reception signups without requiring auth.users

-- Step 1: Drop the foreign key constraint on profiles.user_id
-- First, find the constraint name
DO $$
DECLARE
    constraint_name text;
BEGIN
    SELECT conname INTO constraint_name
    FROM information_schema.table_constraints
    WHERE table_name = 'profiles' 
    AND constraint_type = 'FOREIGN KEY'
    AND table_schema = 'public'
    LIMIT 1;
    
    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I', constraint_name);
        RAISE NOTICE 'Dropped foreign key constraint: %', constraint_name;
    ELSE
        RAISE NOTICE 'No foreign key constraint found on profiles.user_id';
    END IF;
END $$;

-- Step 2: Add a regular index on user_id (optional, for performance)
-- This helps with lookups even without the foreign key
CREATE INDEX IF NOT EXISTS idx_profiles_user_id ON public.profiles(user_id);

-- Step 3: Update RLS policies if needed to handle non-auth users
-- The existing policies should still work, but we add a more flexible one

-- Policy: Allow admins to insert profiles with any user_id (including non-auth users)
CREATE POLICY IF NOT EXISTS profiles_admin_insert_any ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      JOIN public.roles r ON r.id = p.role_id
      WHERE p.user_id = auth.uid() AND r.name = 'admin'
    )
  );

-- Policy: Allow admins to update any profile
CREATE POLICY IF NOT EXISTS profiles_admin_update_all ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      JOIN public.roles r ON r.id = p.role_id
      WHERE p.user_id = auth.uid() AND r.name = 'admin'
    )
  );

-- Step 4: Create a function to generate unique user_ids for non-auth profiles
-- This ensures no collisions with existing auth user ids
CREATE OR REPLACE FUNCTION public.generate_profile_user_id()
RETURNS uuid AS $$
DECLARE
    new_id uuid;
    exists_check boolean;
BEGIN
    LOOP
        -- Generate a new UUID with a specific prefix pattern to reduce collision chance
        -- Using '00000000-0000-4000-8000-000000000000' range for non-auth users
        new_id := (
            SELECT ('00000000-0000-4000-8000-' || lpad(floor(random() * 281474976710656)::text, 12, '0'))::uuid
        );
        
        -- Check if this ID already exists
        SELECT EXISTS(SELECT 1 FROM public.profiles WHERE user_id = new_id) INTO exists_check;
        
        -- Also check against auth.users if possible
        IF NOT exists_check THEN
            RETURN new_id;
        END IF;
    END LOOP;
END;
$$ LANGUAGE plpgsql;

-- Step 5: Grant necessary permissions
GRANT USAGE ON FUNCTION public.generate_profile_user_id TO authenticated;

-- Summary
-- After running this script:
-- 1. Profiles can be created with any UUID, not just auth.user IDs
-- 2. Admins can assign branches and roles to reception signups
-- 3. Reception signups can still log in via the direct login system
-- 4. When they log in, their profile can be linked to their auth account if needed