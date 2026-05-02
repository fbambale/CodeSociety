'use strict';

function renderUsersView(container) {
  container.innerHTML = `
    <div class="toolbar">
      <div><h2>Users</h2></div>
      <div>
        <button id="user-refresh" class="btn">Refresh</button>
      </div>
    </div>
    <div class="grid cols-3">
      <div class="span-3">
        <p class="muted">Manage user profiles. Select a user from the table below to edit their role and branch assignment.</p>
      </div>
      <label>User ID<input id="u-id" placeholder="Select a user from the table" readonly /></label>
      <label>Full Name<input id="u-name" /></label>
      <label>Email<input id="u-email" readonly /></label>
      <label>Role<select id="u-role">
        <option value="1">admin</option>
        <option value="2">staff</option>
        <option value="3">viewer</option>
      </select></label>
      <label>Branch<select id="u-branch"></select></label>
      <div>
        <button id="u-save" class="btn primary">Save Profile</button>
      </div>
    </div>

    <h3>All Users</h3>
    <table class="table" id="users-table"><thead><tr>
      <th>Select</th><th>Name</th><th>Email</th><th>Role</th><th>Branch</th><th>Actions</th>
    </tr></thead><tbody></tbody></table>
  `;
}

async function refreshUsers() {
  const tbody = document.querySelector('#users-table tbody');
  tbody.innerHTML = '<tr><td colspan="5">Loading...</td></tr>';
  const { data: branches } = await listBranches();
  const byId = Object.fromEntries((branches||[]).map(b => [b.id, `${b.name} (${b.code})`]));
  const { data, error } = await listUsers();
  if (error) { tbody.innerHTML = `<tr><td colspan="5">${error.message}</td></tr>`; return; }
  
  if (!data || data.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5">No users found</td></tr>';
    return;
  }

  tbody.innerHTML = data.map(u => {
    const isReceptionSignup = u.source === 'reception_signup';
    const sourceBadge = isReceptionSignup 
      ? '<span class="source-badge reception">Reception</span>' 
      : '';
    
    return `
    <tr style="cursor: pointer;" onclick="selectUserForEdit('${u.user_id}', '${(u.full_name || '').replace(/'/g, "\\'")}', '${(u.email || '').replace(/'/g, "\\'")}', ${u.role_id || 2}, '${u.branch_id || ''}')">
      <td><button class="btn" style="padding: 0.25rem 0.5rem; font-size: 0.8rem;">Edit</button></td>
      <td>${u.full_name ?? ''} ${sourceBadge}</td>
      <td>${u.email ?? ''}</td>
      <td>${u.roles?.name ?? ''}</td>
      <td>${u.branch_id ? (byId[u.branch_id] || u.branch_id) : '<span class="muted">Unassigned</span>'}</td>
    </tr>
  `}).join('');
}

// Make selectUserForEdit available globally
window.selectUserForEdit = function(userId, fullName, email, roleId, branchId) {
  document.getElementById('u-id').value = userId;
  document.getElementById('u-name').value = fullName;
  document.getElementById('u-email').value = email;
  document.getElementById('u-role').value = roleId;
  document.getElementById('u-branch').value = branchId || '';
  showToast('User loaded for editing. Make changes and click Save Profile.');
};

async function loadBranchesForUsers() {
  const sel = document.getElementById('u-branch');
  const { data } = await listBranches();
  sel.innerHTML = '<option value="">Select branch</option>' + (data||[]).map(b => `<option value="${b.id}">${b.name} (${b.code})</option>`).join('');
}

function attachUsersHandlers() {
  document.getElementById('user-refresh').addEventListener('click', refreshUsers);
  document.getElementById('u-save').addEventListener('click', async () => {
    const user_id = document.getElementById('u-id').value.trim();
    const full_name = document.getElementById('u-name').value.trim();
    const role_id = parseInt(document.getElementById('u-role').value, 10);
    const branch_id = document.getElementById('u-branch').value || null;
    if (!user_id) { showToast('User ID required'); return; }
    if (!full_name) { showToast('Full name required'); return; }
    const { error } = await setUserProfile(user_id, { full_name, role_id, branch_id });
    if (error) { showToast(error.message, 'error'); return; }
    showToast('User profile saved');
    refreshUsers();
  });
}

async function initUsersView() {
  const container = document.getElementById('view-users');
  renderUsersView(container);
  await loadBranchesForUsers();
  attachUsersHandlers();
  refreshUsers();
}

window.initUsersView = initUsersView;
