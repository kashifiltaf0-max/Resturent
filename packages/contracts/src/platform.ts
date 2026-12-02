/**
 * M1 platform contracts: authentication, tenancy, access control and account settings.
 *
 * These schemas are the single source of truth for what the API accepts and returns; the handlers
 * are typed from them, the OpenAPI document is generated from them and the web apps import the
 * `Static<>` types. No shape is written twice.
 */
import { type Static, Type } from '@sinclair/typebox';

import { Timestamp, Uuid } from './common';

/* ------------------------------------------------------------------------------------------------
 * Primitives
 * ---------------------------------------------------------------------------------------------- */

const Email = Type.String({ format: 'email', minLength: 3, maxLength: 254 });
const Slug = Type.String({
  pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
  minLength: 2,
  maxLength: 60,
  description: 'Lower-case, hyphen-separated. Used in URLs.',
});
/** Long enough to matter: 12 characters. Breach-list checks belong to the future password policy. */
const Password = Type.String({ minLength: 12, maxLength: 128 });

export const RoleSummarySchema = Type.Object({
  id: Uuid,
  code: Type.String(),
  name: Type.String(),
  isSystem: Type.Boolean(),
});
export type RoleSummary = Static<typeof RoleSummarySchema>;

export const BranchSummarySchema = Type.Object({
  id: Uuid,
  organizationId: Uuid,
  restaurantId: Uuid,
  name: Type.String(),
  code: Type.String(),
  city: Type.Union([Type.String(), Type.Null()]),
  timezone: Type.String(),
  status: Type.Union([Type.String(), Type.Null()]),
});
export type BranchSummary = Static<typeof BranchSummarySchema>;

/* ------------------------------------------------------------------------------------------------
 * Authentication
 * ---------------------------------------------------------------------------------------------- */

export const RegisterRequestSchema = Type.Object({
  email: Email,
  password: Password,
  fullName: Type.String({ minLength: 1, maxLength: 120 }),
});
export type RegisterRequest = Static<typeof RegisterRequestSchema>;

export const LoginRequestSchema = Type.Object({
  email: Email,
  password: Type.String({ minLength: 1, maxLength: 128 }),
});
export type LoginRequest = Static<typeof LoginRequestSchema>;

export const RefreshRequestSchema = Type.Object({
  /** Optional when the refresh token travels as an httpOnly cookie. */
  refreshToken: Type.Optional(Type.String({ minLength: 20, maxLength: 200 })),
});
export type RefreshRequest = Static<typeof RefreshRequestSchema>;

export const ForgotPasswordRequestSchema = Type.Object({ email: Email });
export type ForgotPasswordRequest = Static<typeof ForgotPasswordRequestSchema>;

export const ResetPasswordRequestSchema = Type.Object({
  token: Type.String({ minLength: 20, maxLength: 200 }),
  password: Password,
});
export type ResetPasswordRequest = Static<typeof ResetPasswordRequestSchema>;

export const AcceptInvitationRequestSchema = Type.Object({
  token: Type.String({ minLength: 20, maxLength: 200 }),
  fullName: Type.Optional(Type.String({ minLength: 1, maxLength: 120 })),
  password: Type.Optional(Password),
});
export type AcceptInvitationRequest = Static<typeof AcceptInvitationRequestSchema>;

export const OrganizationMembershipSchema = Type.Object({
  organizationId: Uuid,
  organizationName: Type.String(),
  organizationSlug: Type.String(),
  membershipId: Uuid,
  roles: Type.Array(Type.String(), { description: 'Role codes held in this organization.' }),
});
export type OrganizationMembership = Static<typeof OrganizationMembershipSchema>;

export const AuthenticatedUserSchema = Type.Object({
  id: Uuid,
  email: Type.String(),
  fullName: Type.Union([Type.String(), Type.Null()]),
  jobTitle: Type.Union([Type.String(), Type.Null()]),
  phone: Type.Union([Type.String(), Type.Null()]),
  locale: Type.String(),
  timezone: Type.Union([Type.String(), Type.Null()]),
  status: Type.String(),
});
export type AuthenticatedUser = Static<typeof AuthenticatedUserSchema>;

export const AuthSessionSchema = Type.Object({
  accessToken: Type.String(),
  expiresIn: Type.Integer({ description: 'Access-token lifetime in seconds.' }),
  refreshToken: Type.Optional(
    Type.String({
      description: 'Only returned when cookies are unavailable (API clients, tests).',
    }),
  ),
  user: AuthenticatedUserSchema,
  activeOrganizationId: Type.Union([Uuid, Type.Null()]),
  organizations: Type.Array(OrganizationMembershipSchema),
  roles: Type.Array(Type.String()),
  permissions: Type.Array(Type.String()),
  branches: Type.Union([
    Type.Array(Uuid),
    Type.Null({ description: 'Null means every branch; an array limits branch-scoped roles.' }),
  ]),
});
export type AuthSession = Static<typeof AuthSessionSchema>;

export const SwitchOrganizationRequestSchema = Type.Object({ organizationId: Uuid });
export type SwitchOrganizationRequest = Static<typeof SwitchOrganizationRequestSchema>;

export const MeResponseSchema = Type.Object({
  user: AuthenticatedUserSchema,
  activeOrganizationId: Type.Union([Uuid, Type.Null()]),
  organizations: Type.Array(OrganizationMembershipSchema),
  roles: Type.Array(Type.String()),
  permissions: Type.Array(Type.String()),
  branches: Type.Union([
    Type.Array(Uuid),
    Type.Null({
      description:
        'Null means every branch in the organization; an array limits branch-scoped roles.',
    }),
  ]),
});
export type MeResponse = Static<typeof MeResponseSchema>;

export const InvitationPreviewSchema = Type.Object({
  organizationName: Type.String(),
  email: Type.String(),
  roleName: Type.String(),
  expiresAt: Timestamp,
  status: Type.Union([
    Type.Literal('pending'),
    Type.Literal('accepted'),
    Type.Literal('expired'),
    Type.Literal('revoked'),
  ]),
  requiresAccount: Type.Boolean({
    description: 'True when the invited email has no account yet and must set a password.',
  }),
});
export type InvitationPreview = Static<typeof InvitationPreviewSchema>;

export const MessageResponseSchema = Type.Object({ message: Type.String() });
export type MessageResponse = Static<typeof MessageResponseSchema>;

/* ------------------------------------------------------------------------------------------------
 * Organization
 * ---------------------------------------------------------------------------------------------- */

export const OrganizationSchema = Type.Object({
  id: Uuid,
  name: Type.String(),
  slug: Type.String(),
  status: Type.String(),
  baseCurrency: Type.String(),
  defaultTimezone: Type.String(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Organization = Static<typeof OrganizationSchema>;

export const OrganizationSettingsSchema = Type.Object({
  organizationId: Uuid,
  brandName: Type.Union([Type.String(), Type.Null()]),
  supportEmail: Type.Union([Type.String(), Type.Null()]),
  supportPhone: Type.Union([Type.String(), Type.Null()]),
  websiteUrl: Type.Union([Type.String(), Type.Null()]),
  currency: Type.String(),
  timezone: Type.String(),
  locale: Type.String(),
  weekStartsOn: Type.Integer({ minimum: 0, maximum: 6 }),
  requireMfa: Type.Boolean(),
});
export type OrganizationSettings = Static<typeof OrganizationSettingsSchema>;

export const CreateOrganizationRequestSchema = Type.Object({
  name: Type.String({ minLength: 2, maxLength: 120 }),
  slug: Type.Optional(Slug),
  currency: Type.Optional(Type.String({ minLength: 3, maxLength: 3 })),
  timezone: Type.Optional(Type.String({ minLength: 1, maxLength: 60 })),
});
export type CreateOrganizationRequest = Static<typeof CreateOrganizationRequestSchema>;

export const UpdateOrganizationRequestSchema = Type.Object({
  name: Type.Optional(Type.String({ minLength: 2, maxLength: 120 })),
  baseCurrency: Type.Optional(Type.String({ minLength: 3, maxLength: 3 })),
  defaultTimezone: Type.Optional(Type.String({ minLength: 1, maxLength: 60 })),
});
export type UpdateOrganizationRequest = Static<typeof UpdateOrganizationRequestSchema>;

export const UpdateOrganizationSettingsRequestSchema = Type.Object({
  brandName: Type.Optional(Type.Union([Type.String({ maxLength: 120 }), Type.Null()])),
  supportEmail: Type.Optional(Type.Union([Type.String({ format: 'email' }), Type.Null()])),
  supportPhone: Type.Optional(Type.Union([Type.String({ maxLength: 40 }), Type.Null()])),
  websiteUrl: Type.Optional(Type.Union([Type.String({ maxLength: 300 }), Type.Null()])),
  currency: Type.Optional(Type.String({ minLength: 3, maxLength: 3 })),
  timezone: Type.Optional(Type.String({ minLength: 1, maxLength: 60 })),
  locale: Type.Optional(Type.String({ minLength: 2, maxLength: 10 })),
  weekStartsOn: Type.Optional(Type.Integer({ minimum: 0, maximum: 6 })),
  requireMfa: Type.Optional(Type.Boolean()),
});
export type UpdateOrganizationSettingsRequest = Static<
  typeof UpdateOrganizationSettingsRequestSchema
>;

export const OrganizationListResponseSchema = Type.Object({
  data: Type.Array(OrganizationMembershipSchema),
});
export type OrganizationListResponse = Static<typeof OrganizationListResponseSchema>;

/* ------------------------------------------------------------------------------------------------
 * Restaurant and branch
 * ---------------------------------------------------------------------------------------------- */

export const RestaurantSchema = Type.Object({
  id: Uuid,
  organizationId: Uuid,
  name: Type.String(),
  slug: Type.String(),
  cuisine: Type.Union([Type.String(), Type.Null()]),
  description: Type.Union([Type.String(), Type.Null()]),
  status: Type.String(),
  branchCount: Type.Integer({ minimum: 0 }),
  createdAt: Timestamp,
});
export type Restaurant = Static<typeof RestaurantSchema>;

export const CreateRestaurantRequestSchema = Type.Object({
  name: Type.String({ minLength: 2, maxLength: 120 }),
  slug: Type.Optional(Slug),
  cuisine: Type.Optional(Type.String({ maxLength: 60 })),
  description: Type.Optional(Type.String({ maxLength: 500 })),
});
export type CreateRestaurantRequest = Static<typeof CreateRestaurantRequestSchema>;

export const UpdateRestaurantRequestSchema = Type.Object({
  name: Type.Optional(Type.String({ minLength: 2, maxLength: 120 })),
  cuisine: Type.Optional(Type.Union([Type.String({ maxLength: 60 }), Type.Null()])),
  description: Type.Optional(Type.Union([Type.String({ maxLength: 500 }), Type.Null()])),
  status: Type.Optional(Type.Union([Type.Literal('active'), Type.Literal('archived')])),
});
export type UpdateRestaurantRequest = Static<typeof UpdateRestaurantRequestSchema>;

export const RestaurantListResponseSchema = Type.Object({ data: Type.Array(RestaurantSchema) });
export type RestaurantListResponse = Static<typeof RestaurantListResponseSchema>;

export const BranchSchema = Type.Object({
  id: Uuid,
  organizationId: Uuid,
  restaurantId: Uuid,
  name: Type.String(),
  code: Type.String(),
  addressLine1: Type.Union([Type.String(), Type.Null()]),
  addressLine2: Type.Union([Type.String(), Type.Null()]),
  city: Type.Union([Type.String(), Type.Null()]),
  countryCode: Type.Union([Type.String(), Type.Null()]),
  timezone: Type.String(),
  phone: Type.Union([Type.String(), Type.Null()]),
  status: Type.String(),
  createdAt: Timestamp,
});
export type Branch = Static<typeof BranchSchema>;

export const CreateBranchRequestSchema = Type.Object({
  name: Type.String({ minLength: 2, maxLength: 120 }),
  code: Type.String({ pattern: '^[A-Z0-9-]{2,12}$', description: 'Upper-case short code.' }),
  addressLine1: Type.Optional(Type.String({ maxLength: 200 })),
  addressLine2: Type.Optional(Type.String({ maxLength: 200 })),
  city: Type.Optional(Type.String({ maxLength: 80 })),
  countryCode: Type.Optional(Type.String({ minLength: 2, maxLength: 2 })),
  timezone: Type.Optional(Type.String({ maxLength: 60 })),
  phone: Type.Optional(Type.String({ maxLength: 40 })),
});
export type CreateBranchRequest = Static<typeof CreateBranchRequestSchema>;

export const UpdateBranchRequestSchema = Type.Object({
  name: Type.Optional(Type.String({ minLength: 2, maxLength: 120 })),
  addressLine1: Type.Optional(Type.Union([Type.String({ maxLength: 200 }), Type.Null()])),
  addressLine2: Type.Optional(Type.Union([Type.String({ maxLength: 200 }), Type.Null()])),
  city: Type.Optional(Type.Union([Type.String({ maxLength: 80 }), Type.Null()])),
  countryCode: Type.Optional(
    Type.Union([Type.String({ minLength: 2, maxLength: 2 }), Type.Null()]),
  ),
  timezone: Type.Optional(Type.String({ maxLength: 60 })),
  phone: Type.Optional(Type.Union([Type.String({ maxLength: 40 }), Type.Null()])),
  status: Type.Optional(
    Type.Union([
      Type.Literal('active'),
      Type.Literal('temporarily_closed'),
      Type.Literal('closed'),
    ]),
  ),
});
export type UpdateBranchRequest = Static<typeof UpdateBranchRequestSchema>;

export const BranchListResponseSchema = Type.Object({ data: Type.Array(BranchSchema) });
export type BranchListResponse = Static<typeof BranchListResponseSchema>;

/* ------------------------------------------------------------------------------------------------
 * Members, invitations, roles
 * ---------------------------------------------------------------------------------------------- */

export const MemberSchema = Type.Object({
  membershipId: Uuid,
  userId: Uuid,
  email: Type.String(),
  fullName: Type.Union([Type.String(), Type.Null()]),
  status: Type.String(),
  roles: Type.Array(
    Type.Object({
      assignmentId: Uuid,
      roleId: Uuid,
      roleCode: Type.String(),
      roleName: Type.String(),
      branchId: Type.Union([Uuid, Type.Null()]),
    }),
  ),
  joinedAt: Timestamp,
});
export type Member = Static<typeof MemberSchema>;

export const MemberListResponseSchema = Type.Object({ data: Type.Array(MemberSchema) });
export type MemberListResponse = Static<typeof MemberListResponseSchema>;

export const InviteMemberRequestSchema = Type.Object({
  email: Email,
  roleId: Uuid,
  /** Null or omitted = the role applies to every branch. */
  branchId: Type.Optional(Type.Union([Uuid, Type.Null()])),
});
export type InviteMemberRequest = Static<typeof InviteMemberRequestSchema>;

export const InvitationSchema = Type.Object({
  id: Uuid,
  email: Type.String(),
  roleId: Uuid,
  roleName: Type.String(),
  branchId: Type.Union([Uuid, Type.Null()]),
  expiresAt: Timestamp,
  acceptedAt: Type.Union([Timestamp, Type.Null()]),
  /** Shown once to the inviter so the link can be shared before email delivery exists (M3). */
  acceptUrl: Type.Optional(Type.String()),
});
export type Invitation = Static<typeof InvitationSchema>;

export const InvitationListResponseSchema = Type.Object({ data: Type.Array(InvitationSchema) });
export type InvitationListResponse = Static<typeof InvitationListResponseSchema>;

export const AssignRoleRequestSchema = Type.Object({
  roleId: Uuid,
  branchId: Type.Optional(Type.Union([Uuid, Type.Null()])),
});
export type AssignRoleRequest = Static<typeof AssignRoleRequestSchema>;

export const PermissionSchema = Type.Object({
  id: Uuid,
  code: Type.String(),
  resource: Type.String(),
  action: Type.String(),
  description: Type.Union([Type.String(), Type.Null()]),
});
export type Permission = Static<typeof PermissionSchema>;

export const RoleSchema = Type.Object({
  id: Uuid,
  organizationId: Type.Union([Uuid, Type.Null()]),
  code: Type.String(),
  name: Type.String(),
  description: Type.Union([Type.String(), Type.Null()]),
  isSystem: Type.Boolean(),
  permissions: Type.Array(Type.String()),
  memberCount: Type.Integer({ minimum: 0 }),
});
export type Role = Static<typeof RoleSchema>;

export const RoleListResponseSchema = Type.Object({ data: Type.Array(RoleSchema) });
export type RoleListResponse = Static<typeof RoleListResponseSchema>;

export const CreateRoleRequestSchema = Type.Object({
  name: Type.String({ minLength: 2, maxLength: 80 }),
  description: Type.Optional(Type.String({ maxLength: 300 })),
  permissions: Type.Array(Type.String(), { minItems: 1 }),
});
export type CreateRoleRequest = Static<typeof CreateRoleRequestSchema>;

export const UpdateRoleRequestSchema = Type.Object({
  name: Type.Optional(Type.String({ minLength: 2, maxLength: 80 })),
  description: Type.Optional(Type.Union([Type.String({ maxLength: 300 }), Type.Null()])),
  permissions: Type.Optional(Type.Array(Type.String())),
});
export type UpdateRoleRequest = Static<typeof UpdateRoleRequestSchema>;

export const PermissionListResponseSchema = Type.Object({ data: Type.Array(PermissionSchema) });
export type PermissionListResponse = Static<typeof PermissionListResponseSchema>;

/* ------------------------------------------------------------------------------------------------
 * Account
 * ---------------------------------------------------------------------------------------------- */

export const UpdateProfileRequestSchema = Type.Object({
  fullName: Type.Optional(Type.String({ minLength: 1, maxLength: 120 })),
  phone: Type.Optional(Type.Union([Type.String({ maxLength: 40 }), Type.Null()])),
  jobTitle: Type.Optional(Type.Union([Type.String({ maxLength: 80 }), Type.Null()])),
  locale: Type.Optional(Type.String({ minLength: 2, maxLength: 10 })),
  timezone: Type.Optional(Type.Union([Type.String({ maxLength: 60 }), Type.Null()])),
});
export type UpdateProfileRequest = Static<typeof UpdateProfileRequestSchema>;

export const ChangePasswordRequestSchema = Type.Object({
  currentPassword: Type.String({ minLength: 1, maxLength: 128 }),
  newPassword: Password,
});
export type ChangePasswordRequest = Static<typeof ChangePasswordRequestSchema>;

/* ------------------------------------------------------------------------------------------------
 * Audit
 * ---------------------------------------------------------------------------------------------- */

export const AuditLogEntrySchema = Type.Object({
  id: Uuid,
  action: Type.String(),
  actorType: Type.String(),
  actorId: Type.Union([Uuid, Type.Null()]),
  actorEmail: Type.Union([Type.String(), Type.Null()]),
  targetType: Type.Union([Type.String(), Type.Null()]),
  targetId: Type.Union([Uuid, Type.Null()]),
  requestId: Type.Union([Type.String(), Type.Null()]),
  createdAt: Timestamp,
});
export type AuditLogEntry = Static<typeof AuditLogEntrySchema>;

export const AuditLogListResponseSchema = Type.Object({
  data: Type.Array(AuditLogEntrySchema),
});
export type AuditLogListResponse = Static<typeof AuditLogListResponseSchema>;
