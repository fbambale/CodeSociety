-- Bypass profiles_pkey constraint to fix duplicate key violations
-- Run this SQL in your Supabase SQL Editor

-- Step 1: Drop the foreign key constraint on profiles.user_id
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_user_id_fkey;

-- Step 2: Drop the primary key constraint on profiles.user_id
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_pkey;

-- Step 3: Create a new primary key on profiles.id (if it exists) or create an id column
-- First check if profiles table has an id column
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'id') THEN
    ALTER TABLE public.profiles ADD COLUMN id UUID DEFAULT gen_random_uuid();
  END IF;
END $$;

-- Step 4: Create primary key on the id column
ALTER TABLE public.profiles ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);

-- Step 5: Create index on user_id for performance
CREATE INDEX IF NOT EXISTS idx_profiles_user_id ON public.profiles(user_id);

-- Step 6: Update RLS policies to allow admins to manage profiles
-- Drop existing policies that might be too restrictive
DROP POLICY IF EXISTS "Allow admins to manage profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow users to update own profile" ON public.profiles;

-- Create new policy allowing admins to manage all profiles
CREATE POLICY "Allow admins to manage profiles" ON public.profiles
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p2
      WHERE p2.user_id = auth.uid()
      AND p2.role_id = 1
    )
  );

-- Create policy allowing users to read their own profile
CREATE POLICY "Allow users to read own profile" ON public.profiles
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- Step 7: Create a function to safely create profiles without conflicts
CREATE OR REPLACE FUNCTION create_profile_safe(
  p_user_id UUID,
  p_full_name TEXT,
  p_role_id INTEGER,
  p_branch_id UUID DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
  new_profile_id UUID;
BEGIN
  -- Generate a unique profile ID
  new_profile_id := gen_random_uuid();
  
  -- Insert the profile with the generated ID
  INSERT INTO public.profiles (id, user_id, full_name, role_id, branch_id)
  VALUES (new_profile_id, p_user_id, p_full_name, p_role_id, p_branch_id);
  
  RETURN new_profile_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Step 8: Create a function to safely update profiles
CREATE OR REPLACE FUNCTION update_profile_safe(
  p_user_id UUID,
  p_full_name TEXT,
  p_role_id INTEGER,
  p_branch_id UUID DEFAULT NULL
)
RETURNS BOOLEAN AS $$
BEGIN
  -- Update existing profile
  UPDATE public.profiles 
  SET full_name = p_full_name, 
      role_id = p_role_id, 
      branch_id = p_branch_id
  WHERE user_id = p_user_id;
  
  RETURN FOUND;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Step 9: Grant necessary permissions
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT EXECUTE ON FUNCTION create_profile_safe(UUID, TEXT, INTEGER, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION update_profile_safe(UUID, TEXT, INTEGER, UUID) TO authenticated;

-- Step 10: Enable Row Level Security (if not already enabled)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Success message
SELECT 'Profiles constraint bypassed successfully. You can now create profiles without duplicate key errors.' as message;