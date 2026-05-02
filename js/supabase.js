'use strict';

// Supabase initialization
const SUPABASE_URL = 'https://ghqvwricjjdgikbpyfsh.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdocXZ3cmljampkZ2lrYnB5ZnNoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk0MjQ5NDMsImV4cCI6MjA4NTAwMDk0M30.CJLRWU8WUE45pO9uwndnwiJ28W35a9LF8aFv5ndfs-Q';

// Load Supabase CDN
const sbScript = document.createElement('script');
sbScript.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
document.head.appendChild(sbScript);

let supabaseClient;
sbScript.onload = () => {
  supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  });
};

// First-run helpers: admin bootstrap without SQL editor
async function hasAnyAdmin() {
  await ensureReady();
  const { data, error } = await supabaseClient
    .from('profiles')
    .select('user_id, role_id, roles:role_id(name)')
    .eq('roles.name', 'admin')
    .limit(1);
  if (error) return false;
  return Array.isArray(data) && data.length > 0;
}

async function bootstrapAdminIfNone(fullNameFallback = 'Administrator') {
  await ensureReady();
  const exists = await hasAnyAdmin();
  if (exists) return { created: false };
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) return { created: false, error: { message: 'Not signed in' } };
  // Try to upsert admin profile for current user
  const payload = { user_id: user.id, full_name: user.user_metadata?.full_name || fullNameFallback, role_id: 1, branch_id: null };
  const { data, error } = await supabaseClient.from('profiles').upsert(payload).select('*').single();
  if (error) return { created: false, error };
  return { created: true, data };
}

async function ensureReady() {
  if (supabaseClient) return;
  await new Promise(resolve => {
    const id = setInterval(() => {
      if (supabaseClient) { clearInterval(id); resolve(); }
    }, 50);
  });
}

// Auth
async function signUp(email, password, userMeta = {}) {
  await ensureReady();
  return supabaseClient.auth.signUp({ email, password, options: { data: userMeta, emailRedirectTo: window.location.origin + '/index.html' } });
}

// Direct signup - saves to reception_signups table without using Supabase Auth
// This bypasses auth limits and allows unlimited reception signups
async function directSignup(fullName, email, password) {
  await ensureReady();
  
  // Simple password hashing using Web Crypto API (SHA-256)
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashedPassword = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  
  // Insert directly into reception_signups table
  const { data: result, error } = await supabaseClient
    .from('reception_signups')
    .insert({
      full_name: fullName,
      email: email,
      password_hash: hashedPassword,
      status: 'pending',
      created_at: new Date().toISOString()
    })
    .select()
    .single();
  
  if (error) {
    return { data: null, error };
  }
  
  return { data: result, error: null };
}

// Direct login - checks reception_signups table for users who signed up without auth
// Falls back to Supabase Auth if not found in reception_signups
async function directLogin(email, password) {
  await ensureReady();
  
  // Simple password hashing using Web Crypto API (SHA-256)
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashedPassword = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  
  // Check reception_signups table first
  const { data: signup, error: signupError } = await supabaseClient
    .from('reception_signups')
    .select('id, full_name, email, status')
    .eq('email', email)
    .eq('password_hash', hashedPassword)
    .maybeSingle();
  
  if (signupError) {
    return { data: null, error: signupError, source: 'reception_signups' };
  }
  
  if (signup) {
    // Check if account is approved
    if (signup.status === 'rejected') {
      return { data: null, error: { message: 'Your account has been rejected. Please contact support.' }, source: 'reception_signups' };
    }
    if (signup.status === 'pending') {
      return { data: { ...signup, needs_approval: true }, error: null, source: 'reception_signups' };
    }
    // Account is approved - return success
    return { data: { ...signup, needs_approval: false }, error: null, source: 'reception_signups' };
  }
  
  // Not found in reception_signups, return null to try Supabase Auth
  return { data: null, error: null, source: 'auth' };
}
async function signIn(email, password) {
  await ensureReady();
  return supabaseClient.auth.signInWithPassword({ email, password });
}
async function signOut() {
  await ensureReady();
  await supabaseClient.auth.signOut();
}
async function getSession() {
  await ensureReady();
  const { data } = await supabaseClient.auth.getSession();
  return data.session;
}
async function ensureSessionOrRedirect() {
  const session = await getSession();
  if (!session) window.location.href = 'index.html';
}

// Auto-create staff profile on first login if admin exists and user has none
async function ensureStaffProfileIfNoProfile() {
  await ensureReady();
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) return { created: false, reason: 'no-user' };
  // Check if profile exists
  const { data: existing, error: selErr } = await supabaseClient.from('profiles').select('user_id').eq('user_id', user.id).maybeSingle();
  if (selErr && selErr.code === 'PGRST116') {
    // ignore no rows error
  }
  if (existing) return { created: false, reason: 'profile-exists' };
  // Require at least one admin present to avoid complete self-service escalation
  const adminExists = await hasAnyAdmin();
  if (!adminExists) return { created: false, reason: 'no-admin' };
  // Fetch role id for 'staff' dynamically in case ids differ
  const { data: rolesData } = await supabaseClient.from('roles').select('id,name').eq('name','staff').limit(1);
  const staffRoleId = rolesData && rolesData[0]?.id ? rolesData[0].id : 2;
  const payload = { user_id: user.id, full_name: user.user_metadata?.full_name || 'Reception', role_id: staffRoleId, branch_id: null };
  const { data, error } = await supabaseClient.from('profiles').upsert(payload).select('*').single();
  if (error) return { created: false, error };
  return { created: true, data };
}

// Helpers: current user profile/role
async function getMyProfile() {
  await ensureReady();
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabaseClient.from('profiles').select('user_id, full_name, role_id, branch_id, roles:role_id(name)').eq('user_id', user.id).maybeSingle();
  if (error) return null;
  return data;
}

function requireRole(profile, allowed) {
  return profile && profile.roles && allowed.includes(profile.roles.name);
}

// Data access layers
// Branches
async function listBranches() {
  await ensureReady();
  return supabaseClient.from('branches').select('*').order('name');
}
async function createBranch(payload) {
  await ensureReady();
  return supabaseClient.from('branches').insert(payload).select('*').single();
}
async function updateBranch(id, payload) {
  await ensureReady();
  return supabaseClient.from('branches').update(payload).eq('id', id).select('*').single();
}
async function deleteBranch(id) {
  await ensureReady();
  return supabaseClient.from('branches').delete().eq('id', id);
}

// Clients
async function listClients({ search = '', limit = 25, offset = 0 } = {}) {
  await ensureReady();
  let q = supabaseClient.from('clients').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
  if (search) {
    q = q.or(`first_name.ilike.%${search}%,last_name.ilike.%${search}%,email.ilike.%${search}%,national_id.ilike.%${search}%`);
  }
  return q;
}
async function createClient(payload) {
  await ensureReady();
  const { data: { user } } = await supabaseClient.auth.getUser();
  payload.created_by = user?.id ?? null;
  // Always set created_at explicitly so it's never stored as epoch/null
  payload.created_at = new Date().toISOString();
  // Fix: keep dob as a plain date string (YYYY-MM-DD) so Supabase stores it as a date, not a UTC-shifted timestamp
  payload.dob = payload.dob || null;
  return supabaseClient.from('clients').insert(payload).select('*').single();
}
async function updateClient(id, payload) {
  await ensureReady();
  payload.updated_at = new Date().toISOString();
  // Fix: keep dob as a plain date string (YYYY-MM-DD) so Supabase stores it as a date, not a UTC-shifted timestamp
  payload.dob = payload.dob || null;
  return supabaseClient.from('clients').update(payload).eq('id', id).select('*').single();
}
async function deleteClient(id) {
  await ensureReady();
  return supabaseClient.from('clients').delete().eq('id', id);
}

// Users - returns profiles with their roles, plus approved reception signups with branch data
async function listUsers() {
  await ensureReady();
  
  // Get profiles with their roles
  const { data: profiles, error: profilesError } = await supabaseClient
    .from('profiles')
    .select('user_id, full_name, branch_id, role_id, roles:role_id(name)');
  
  if (profilesError) {
    return { data: null, error: profilesError };
  }
  
  // Get approved reception signups WITH branch data
  const { data: approvedSignups, error: signupsError } = await supabaseClient
    .from('reception_signups')
    .select('id, full_name, email, status, branch')
    .eq('status', 'approved');
  
  if (signupsError) {
    console.warn('Could not fetch reception signups:', signupsError.message);
  }
  
  // Get staff role for reception signups
  const { data: rolesData } = await supabaseClient
    .from('roles')
    .select('id')
    .eq('name', 'staff')
    .maybeSingle();
  
  const staffRoleId = rolesData?.id || 2;
  
  // Combine profiles with approved reception signups
  const users = [];
  const profileNames = new Set();
  
  // Add profiles (with empty email since it's not in profiles table)
  (profiles || []).forEach(p => {
    profileNames.add(p.full_name);
    users.push({
      user_id: p.user_id,
      full_name: p.full_name,
      email: '', // Email not available in profiles table
      branch_id: p.branch_id,
      role_id: p.role_id,
      roles: p.roles,
      source: 'profile'
    });
  });
  
  // Add approved reception signups that don't have profiles yet
  (approvedSignups || []).forEach(s => {
    // Only add if no profile exists with the same name
    if (!profileNames.has(s.full_name)) {
      users.push({
        user_id: 'reception_' + s.id,
        full_name: s.full_name,
        email: s.email,
        branch_id: s.branch, // Use branch from reception_signups table
        role_id: staffRoleId,
        roles: { name: 'staff' },
        source: 'reception_signup'
      });
    }
  });
  
  return { data: users, error: null };
}
async function setUserProfile(user_id, { full_name, role_id, branch_id }) {
  await ensureReady();
  
  // Check if this is a reception signup (has the 'reception_' prefix)
  if (user_id.startsWith('reception_')) {
    // Extract the actual reception_signup id
    const receptionSignupId = user_id.substring('reception_'.length);
    
    // Get the reception signup details
    const { data: signup, error: signupError } = await supabaseClient
      .from('reception_signups')
      .select('id, email, status, full_name')
      .eq('id', receptionSignupId)
      .eq('status', 'approved')
      .maybeSingle();
    
    if (signupError || !signup) {
      return { error: { message: 'Reception signup not found or not approved' } };
    }
    
    // For reception signups, ONLY update the reception_signups table
    // This ensures the branch is saved and we don't touch the profiles table
    // Get the branch name directly from the branch_id (which is the branch name from the dropdown)
    const branchName = branch_id || null;
    
    const { error: signupUpdateError } = await supabaseClient
      .from('reception_signups')
      .update({ 
        branch: branchName,
        updated_at: new Date().toISOString() 
      })
      .eq('id', receptionSignupId);
    
    if (signupUpdateError) {
      return { error: signupUpdateError };
    }
    
    // Return success - we only care about updating reception_signups data
    return { data: { message: 'Branch assignment saved successfully' }, error: null };
  }
  
  // For regular profiles (auth users), return error - we only handle reception signups
  return { error: { message: 'Only reception signups can be managed through this interface. Regular auth users are handled separately.' } };
}

// Helper function to get branch name from ID
async function getBranchName(branchId) {
  try {
    const { data } = await supabaseClient
      .from('branches')
      .select('name')
      .eq('id', branchId)
      .maybeSingle();
    
    return data?.name || '';
  } catch (error) {
    return '';
  }
}

// Hard admin mapping: ensure this email is always admin on login
const HARD_ADMIN_EMAIL = 'francescobambale@gmail.com';
async function ensureHardAdminProfile() {
  await ensureReady();
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) return { ensured: false, reason: 'no-user' };
  const email = (user.email || '').toLowerCase();
  if (email !== HARD_ADMIN_EMAIL.toLowerCase()) return { ensured: false, reason: 'not-hard-admin' };
  const payload = {
    user_id: user.id,
    full_name: user.user_metadata?.full_name || 'Administrator',
    role_id: 1, // admin
    branch_id: null,
  };
  const { data, error } = await supabaseClient.from('profiles').upsert(payload).select('*').single();
  if (error) return { ensured: false, error };
  return { ensured: true, data };
}
 
// Analytics: list clients with optional date range (for reports/charts)
async function listClientsForAnalytics({ fromDate = null, toDate = null } = {}) {
  await ensureReady();
  let q = supabaseClient.from('clients').select('id, branch_id, created_at', { count: 'exact' });
  if (fromDate) q = q.gte('created_at', fromDate);
  if (toDate) q = q.lte('created_at', toDate);
  return q;
}
window.listClientsForAnalytics = listClientsForAnalytics;

window.signUp = signUp;
window.directSignup = directSignup;
window.directLogin = directLogin;
window.signIn = signIn;
window.signOut = signOut;
window.getSession = getSession;
window.ensureSessionOrRedirect = ensureSessionOrRedirect;
window.ensureStaffProfileIfNoProfile = ensureStaffProfileIfNoProfile;
window.getMyProfile = getMyProfile;
window.requireRole = requireRole;
window.listBranches = listBranches;
window.createBranch = createBranch;
window.updateBranch = updateBranch;
window.deleteBranch = deleteBranch;
window.listClients = listClients;
window.createClient = createClient;
window.updateClient = updateClient;
window.deleteClient = deleteClient;
window.listUsers = listUsers;
window.setUserProfile = setUserProfile;
window.hasAnyAdmin = hasAnyAdmin;
window.bootstrapAdminIfNone = bootstrapAdminIfNone;
window.ensureHardAdminProfile = ensureHardAdminProfile;