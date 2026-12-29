'use client';

import type {
  BranchListResponse,
  Invitation,
  InvitationListResponse,
  Member,
  MemberListResponse,
  RoleListResponse,
} from '@restaurant-os/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  Field,
  Input,
  Select,
  SurfaceNotice,
} from '@restaurant-os/ui';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';
import { useResource } from '@/lib/use-resource';

/** User management (screen 8): the roster, role assignment and invitations. */
export default function TeamPage() {
  const { activeOrganizationId, can, user } = useAuth();

  const members = useResource(
    () => api.get<MemberListResponse>(`/organizations/${activeOrganizationId}/members`),
    [activeOrganizationId],
  );
  const invitations = useResource(
    () => api.get<InvitationListResponse>(`/organizations/${activeOrganizationId}/invitations`),
    [activeOrganizationId],
  );
  const roles = useResource(
    () => api.get<RoleListResponse>(`/organizations/${activeOrganizationId}/roles`),
    [activeOrganizationId],
  );
  const branches = useResource(
    () => api.get<BranchListResponse>('/branches'),
    [activeOrganizationId],
  );

  const [invite, setInvite] = useState({ email: '', roleId: '', branchId: '' });
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);

  async function sendInvite(event: React.FormEvent) {
    event.preventDefault();
    setInviteError(null);
    setInviteLink(null);
    setBusy(true);
    try {
      const result = await api.post<{ data: Invitation[] }>(
        `/organizations/${activeOrganizationId}/invitations`,
        {
          email: invite.email.trim(),
          roleId: invite.roleId || roles.data?.data[0]?.id,
          branchId: invite.branchId || null,
        },
      );
      setInviteLink(result.data[0]?.acceptUrl ?? null);
      setInvite({ email: '', roleId: invite.roleId, branchId: '' });
      await invitations.reload();
    } catch (caught) {
      setInviteError(
        caught instanceof ApiError ? caught.message : 'Unable to send the invitation.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function grantRole(membershipId: string, roleId: string) {
    setRowError(null);
    try {
      await api.post(`/members/${membershipId}/roles`, { roleId });
      await members.reload();
    } catch (caught) {
      setRowError(caught instanceof ApiError ? caught.message : 'Unable to assign the role.');
    }
  }

  async function removeMember(membershipId: string) {
    setRowError(null);
    try {
      await api.delete(`/members/${membershipId}`);
      await members.reload();
    } catch (caught) {
      setRowError(caught instanceof ApiError ? caught.message : 'Unable to remove the member.');
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Team"
        description="Who can access this organization, and with which role."
      />

      {rowError ? (
        <SurfaceNotice tone="danger" title="Action failed">
          {rowError}
        </SurfaceNotice>
      ) : null}

      {can('member.invite') ? (
        <Card>
          <CardContent>
            <form onSubmit={sendInvite} className="flex flex-col gap-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Email" required>
                  {(props) => (
                    <Input
                      {...props}
                      type="email"
                      value={invite.email}
                      onChange={(event) => setInvite({ ...invite, email: event.target.value })}
                      required
                    />
                  )}
                </Field>
                <Field label="Role" required>
                  {(props) => (
                    <Select
                      {...props}
                      value={invite.roleId}
                      onChange={(event) => setInvite({ ...invite, roleId: event.target.value })}
                      required
                    >
                      <option value="">Choose a role…</option>
                      {roles.data?.data.map((role) => (
                        <option key={role.id} value={role.id}>
                          {role.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <Field label="Branch" hint="Leave empty for every branch.">
                  {(props) => (
                    <Select
                      {...props}
                      value={invite.branchId}
                      onChange={(event) => setInvite({ ...invite, branchId: event.target.value })}
                    >
                      <option value="">All branches</option>
                      {branches.data?.data.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <div className="flex items-end">
                  <Button type="submit" loading={busy} className="w-full">
                    Send invitation
                  </Button>
                </div>
              </div>

              {inviteError ? (
                <SurfaceNotice tone="danger" title="Could not invite">
                  {inviteError}
                </SurfaceNotice>
              ) : null}
              {inviteLink ? (
                <SurfaceNotice tone="success" title="Invitation created">
                  <span className="break-all font-mono text-caption">{inviteLink}</span>
                  <p className="mt-1">
                    Share this single-use link. Email delivery arrives with notifications in M3.
                  </p>
                </SurfaceNotice>
              ) : null}
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-body-sm">
            <thead className="text-caption uppercase tracking-wide text-content-muted">
              <tr>
                <th className="pb-2 font-medium">Member</th>
                <th className="pb-2 font-medium">Roles</th>
                <th className="pb-2 font-medium">Status</th>
                <th className="pb-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {members.loading ? (
                <tr>
                  <td colSpan={4} className="py-4 text-content-muted">
                    Loading members…
                  </td>
                </tr>
              ) : members.error ? (
                <tr>
                  <td colSpan={4} className="py-4 text-danger-700">
                    {members.error}
                  </td>
                </tr>
              ) : (
                members.data?.data.map((member: Member) => (
                  <tr key={member.membershipId}>
                    <td className="py-3">
                      <div className="flex flex-col">
                        <span className="font-medium">{member.fullName ?? member.email}</span>
                        <span className="text-caption text-content-muted">{member.email}</span>
                      </div>
                    </td>
                    <td className="py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {member.roles.map((role) => (
                          <Badge
                            key={role.assignmentId}
                            tone={role.roleCode === 'owner' ? 'brand' : 'neutral'}
                          >
                            {role.roleName}
                            {role.branchId ? ' · branch' : ''}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="py-3">
                      <span className="text-caption text-content-muted">{member.status}</span>
                    </td>
                    <td className="py-3">
                      <div className="flex items-center justify-end gap-2">
                        {can('role.assign') ? (
                          <Select
                            aria-label={`Add role for ${member.email}`}
                            className="h-8 w-40 text-caption"
                            value=""
                            onChange={(event) => {
                              if (event.target.value)
                                void grantRole(member.membershipId, event.target.value);
                            }}
                          >
                            <option value="">Add role…</option>
                            {roles.data?.data.map((role) => (
                              <option key={role.id} value={role.id}>
                                {role.name}
                              </option>
                            ))}
                          </Select>
                        ) : null}
                        {can('member.remove') && member.userId !== user?.id ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void removeMember(member.membershipId)}
                          >
                            Remove
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="overflow-x-auto">
          <h2 className="mb-3 text-heading-sm font-semibold">Invitations</h2>
          <table className="w-full min-w-[560px] text-left text-body-sm">
            <thead className="text-caption uppercase tracking-wide text-content-muted">
              <tr>
                <th className="pb-2 font-medium">Email</th>
                <th className="pb-2 font-medium">Role</th>
                <th className="pb-2 font-medium">Expires</th>
                <th className="pb-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {invitations.data?.data.length ? (
                invitations.data.data.map((invitation) => (
                  <tr key={invitation.id}>
                    <td className="py-3">{invitation.email}</td>
                    <td className="py-3">{invitation.roleName}</td>
                    <td className="py-3 text-content-muted">
                      {new Date(invitation.expiresAt).toLocaleDateString()}
                    </td>
                    <td className="py-3">
                      <Badge tone={invitation.acceptedAt ? 'success' : 'info'}>
                        {invitation.acceptedAt ? 'accepted' : 'pending'}
                      </Badge>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={4} className="py-4 text-content-muted">
                    No pending invitations.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
