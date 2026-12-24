import React, { useEffect, useState } from 'react';
import { Shield, UserCheck, UserPlus } from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { useApp } from '../context/AppContext';
import { ROLE_DEFINITIONS } from '../services/supplySenseEngine';

const EMPTY_NEW_USER = {
  fullName: '',
  email: '',
  password: '',
  role: 'inventory_manager',
  department: 'Operations',
  phone: '',
};

export function SettingsPage() {
  const { state, currentUser, roleMeta, can, updateProfile, assignRole, createUserByAdmin } = useApp();
  const isAdmin = can('manage_users');

  const [tab, setTab] = useState('profile'); // 'profile' | 'rbac'
  const [profileForm, setProfileForm] = useState({
    fullName: currentUser?.fullName || '',
    companyName: currentUser?.companyName || '',
    phone: currentUser?.phone || '',
    department: currentUser?.department || '',
    newPassword: '',
  });

  useEffect(() => {
    if (currentUser) {
      setProfileForm((prev) => ({
        ...prev,
        fullName: currentUser.fullName || '',
        companyName: currentUser.companyName || '',
        phone: currentUser.phone || '',
        department: currentUser.department || '',
      }));
    }
  }, [currentUser]);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [newUserForm, setNewUserForm] = useState(EMPTY_NEW_USER);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      await updateProfile({
        ...profileForm,
        newPassword: profileForm.newPassword || null,
      });
      setProfileForm((p) => ({ ...p, newPassword: '' }));
      setFeedback({ type: 'success', text: 'Your account profile details were saved to PostgreSQL.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleRoleChange = async (userId, nextRole, nextActive) => {
    setFeedback({ type: '', text: '' });
    try {
      await assignRole(userId, nextRole, nextActive);
      setFeedback({ type: 'success', text: 'User role & permissions updated.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      const created = await createUserByAdmin(newUserForm);
      setUserModalOpen(false);
      setNewUserForm(EMPTY_NEW_USER);
      setFeedback({
        type: 'success',
        text: `Created account for ${created.fullName} (${ROLE_DEFINITIONS[created.role]?.label}).`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const activeUsersCount = state.users.filter((u) => u.isActive).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[#0D1633]">Settings &amp; Access</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Manage your account profile, team members &amp; role-based permissions.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setFeedback({ type: '', text: '' });
              setNewUserForm(EMPTY_NEW_USER);
              setUserModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#009966] px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#007F55] cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            <span>Add team member</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Team members" value={state.users.length} subtitle="Registered workspace users" />
        <StatCard label="Active accounts" value={activeUsersCount} subtitle="Enabled workspace logins" />
        <StatCard label="Defined roles" value={Object.keys(ROLE_DEFINITIONS).length} subtitle="Enforced access profiles" />
        <StatCard label="Your active role" value={roleMeta?.label} subtitle={`${roleMeta?.permissions.length} permissions`} />
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-[#EAE8DF]">
        <button
          type="button"
          onClick={() => setTab('profile')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
            tab === 'profile' ? 'border-[#009966] text-[#009966]' : 'border-transparent text-slate-500 hover:text-[#0D1633]'
          }`}
        >
          My Profile
        </button>
        <button
          type="button"
          onClick={() => setTab('rbac')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
            tab === 'rbac' ? 'border-[#009966] text-[#009966]' : 'border-transparent text-slate-500 hover:text-[#0D1633]'
          }`}
        >
          Users &amp; Role Permissions
        </button>
      </div>

      {feedback.text && !userModalOpen && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-[#009966]/30 bg-[#E6F7F1] text-[#007F55]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {tab === 'profile' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <form onSubmit={handleSaveProfile} className="lg:col-span-2 rounded-2xl border border-[#EAE8DF] bg-white p-6 space-y-4 text-xs">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0D1633]">
              <UserCheck className="h-4 w-4 text-[#009966]" />
              <span>Account Details</span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block font-semibold text-[#0D1633] mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={profileForm.fullName}
                  onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0D1633] mb-1">Company / Workspace *</label>
                <input
                  type="text"
                  required
                  value={profileForm.companyName}
                  onChange={(e) => setProfileForm({ ...profileForm, companyName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0D1633] mb-1">Phone</label>
                <input
                  type="text"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0D1633] mb-1">Department</label>
                <input
                  type="text"
                  value={profileForm.department}
                  onChange={(e) => setProfileForm({ ...profileForm, department: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0D1633] mb-1">Work Email (Read-only)</label>
                <input
                  type="email"
                  disabled
                  value={currentUser?.email || ''}
                  className="w-full rounded-xl border border-slate-200 bg-[#FAF9F4] px-3 py-2 text-slate-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0D1633] mb-1">New Password (Optional)</label>
                <input
                  type="password"
                  minLength={6}
                  value={profileForm.newPassword}
                  onChange={(e) => setProfileForm({ ...profileForm, newPassword: e.target.value })}
                  placeholder="Leave blank to keep current"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                className="rounded-xl bg-[#009966] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#007F55] cursor-pointer"
              >
                Save changes
              </button>
            </div>
          </form>

          <div className="rounded-2xl border border-[#EAE8DF] bg-white p-6 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0D1633]">
              <Shield className="h-4 w-4 text-[#009966]" />
              <span>Active Permissions</span>
            </div>
            <p className="text-slate-500">
              Signed in as <strong>{roleMeta?.label}</strong>. Permitted actions:
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {roleMeta?.permissions.map((perm) => (
                <span key={perm} className="rounded-full bg-[#E6F7F1] px-2.5 py-1 text-[11px] font-semibold text-[#007F55]">
                  {perm}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'rbac' && (
        <div className="space-y-4">
          {!isAdmin && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
              Only <strong>Administrators</strong> can create users, reassign roles, or deactivate accounts.
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-[#EAE8DF] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EAE8DF] bg-[#FAF9F4] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">User</th>
                    <th className="px-5 py-3.5">Department</th>
                    <th className="px-5 py-3.5">Assigned Role</th>
                    <th className="px-5 py-3.5">Account Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE8DF]">
                  {state.users.map((u) => (
                    <tr key={u.id} className="hover:bg-[#FAF9F4]/60">
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-[#0D1633]">{u.fullName}</div>
                        <div className="text-[11px] text-slate-400">{u.email}</div>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">{u.department}</td>
                      <td className="px-5 py-3.5">
                        {isAdmin ? (
                          <select
                            value={u.role}
                            onChange={(e) => handleRoleChange(u.id, e.target.value, u.isActive)}
                            className="rounded-xl border border-[#EAE8DF] bg-[#FAF9F4] px-3 py-1.5 text-xs font-semibold text-[#0D1633] focus:border-[#009966] focus:outline-none"
                          >
                            {Object.entries(ROLE_DEFINITIONS).map(([key, def]) => (
                              <option key={key} value={key}>
                                {def.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${ROLE_DEFINITIONS[u.role]?.badgeClass}`}>
                            {ROLE_DEFINITIONS[u.role]?.label}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        {isAdmin && u.id !== currentUser?.id ? (
                          <button
                            type="button"
                            onClick={() => handleRoleChange(u.id, u.role, !u.isActive)}
                            className={`rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                              u.isActive ? 'bg-[#E6F7F1] text-[#007F55]' : 'bg-red-50 text-red-700'
                            }`}
                          >
                            {u.isActive ? 'Active (Click to Deactivate)' : 'Deactivated (Click to Enable)'}
                          </button>
                        ) : (
                          <span className="inline-flex rounded-full bg-[#E6F7F1] px-2.5 py-0.5 text-[11px] font-semibold text-[#007F55]">
                            {u.isActive ? 'Active' : 'Deactivated'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Admin Add Team Member Modal */}
      <Modal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title="Add Team Member"
        subtitle="Create a new user account with a specific role and credentials."
      >
        <form onSubmit={handleCreateUser} className="space-y-3.5 text-xs">
          {feedback.text && userModalOpen && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">{feedback.text}</div>
          )}
          <div>
            <label className="block font-semibold text-[#0D1633] mb-1">Full Name *</label>
            <input
              type="text"
              required
              value={newUserForm.fullName}
              onChange={(e) => setNewUserForm({ ...newUserForm, fullName: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Work Email *</label>
              <input
                type="email"
                required
                value={newUserForm.email}
                onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Initial Password *</label>
              <input
                type="password"
                required
                minLength={6}
                value={newUserForm.password}
                onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Assigned Role *</label>
              <select
                value={newUserForm.role}
                onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              >
                {Object.entries(ROLE_DEFINITIONS).map(([key, def]) => (
                  <option key={key} value={key}>
                    {def.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Department</label>
              <input
                type="text"
                value={newUserForm.department}
                onChange={(e) => setNewUserForm({ ...newUserForm, department: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setUserModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#009966] px-5 py-2 font-semibold text-white hover:bg-[#007F55] cursor-pointer"
            >
              Create User
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
