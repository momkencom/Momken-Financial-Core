import { ConflictException, ForbiddenException } from '@nestjs/common';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { AuthenticatedSession } from '../auth/auth.service';

export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

export function computeAuditEventHash(input: {
  id: string;
  installationId: string;
  companyId: string;
  actorUserId: string | null;
  targetUserId: string | null;
  action: string;
  metadata: unknown;
  createdAtIso: string;
  prevHash: string | null;
}): string {
  const payload = canonicalJson({
    id: input.id,
    installationId: input.installationId,
    companyId: input.companyId,
    actorUserId: input.actorUserId ?? null,
    targetUserId: input.targetUserId ?? null,
    action: input.action,
    metadata: input.metadata ?? {},
    createdAtIso: input.createdAtIso,
    prevHash: input.prevHash ?? null,
  });

  const hmacKey = (process.env.MFC_AUDIT_HMAC_KEY ?? '').trim();
  if (hmacKey.length >= 16) {
    return createHmac('sha256', hmacKey).update(payload, 'utf8').digest('hex');
  }
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}

export async function requireAnyPermission(
  tx: any,
  t: any,
  actor: AuthenticatedSession,
  permissionCodes: string[],
): Promise<void> {
  const rows = await tx
    .select({ code: t.rolePermissions.permissionCode })
    .from(t.memberships)
    .innerJoin(
      t.users,
      and(eq(t.users.id, t.memberships.userId), eq(t.users.installationId, t.memberships.installationId)),
    )
    .innerJoin(
      t.membershipRoles,
      and(
        eq(t.membershipRoles.membershipId, t.memberships.id),
        eq(t.membershipRoles.installationId, t.memberships.installationId),
        eq(t.membershipRoles.companyId, t.memberships.companyId),
      ),
    )
    .innerJoin(
      t.roles,
      and(
        eq(t.roles.id, t.membershipRoles.roleId),
        eq(t.roles.installationId, t.membershipRoles.installationId),
        eq(t.roles.companyId, t.membershipRoles.companyId),
      ),
    )
    .innerJoin(
      t.rolePermissions,
      and(
        eq(t.rolePermissions.roleId, t.roles.id),
        eq(t.rolePermissions.installationId, t.roles.installationId),
        eq(t.rolePermissions.companyId, t.roles.companyId),
      ),
    )
    .where(
      and(
        eq(t.memberships.installationId, actor.installationId),
        eq(t.memberships.companyId, actor.companyId),
        eq(t.memberships.userId, actor.userId),
        eq(t.memberships.isActive, true),
        eq(t.users.isActive, true),
        inArray(t.rolePermissions.permissionCode, permissionCodes),
      ),
    )
    .limit(1);

  if (!rows.length) {
    throw new ForbiddenException(`Missing permission: ${permissionCodes.join(' or ')}.`);
  }
}

export async function writeCompanyAudit(
  tx: any,
  t: any,
  actor: AuthenticatedSession,
  action: string,
  metadata: Record<string, unknown>,
  targetUserId: string | null = null,
): Promise<void> {
  const [latest] = await tx
    .select({
      eventHash: t.auditEvents.eventHash,
      createdAt: t.auditEvents.createdAt,
    })
    .from(t.auditEvents)
    .where(
      and(
        eq(t.auditEvents.installationId, actor.installationId),
        eq(t.auditEvents.companyId, actor.companyId),
      ),
    )
    .orderBy(desc(t.auditEvents.createdAt), desc(t.auditEvents.id))
    .limit(1);

  const latestMs = latest?.createdAt ? new Date(latest.createdAt).getTime() : 0;
  const nowMs = Math.max(Date.now(), latestMs + 1);
  const createdAt = new Date(nowMs);
  const id = randomUUID();
  const prevHash = latest?.eventHash ?? null;
  const normalizedMeta = JSON.parse(canonicalJson(metadata ?? {}));
  const eventHash = computeAuditEventHash({
    id,
    installationId: actor.installationId,
    companyId: actor.companyId,
    actorUserId: actor.userId ?? null,
    targetUserId: targetUserId ?? null,
    action,
    metadata: normalizedMeta,
    createdAtIso: createdAt.toISOString(),
    prevHash,
  });

  await tx.insert(t.auditEvents).values({
    id,
    installationId: actor.installationId,
    companyId: actor.companyId,
    actorUserId: actor.userId,
    targetUserId,
    action,
    metadata: normalizedMeta,
    prevHash,
    eventHash,
    createdAt,
  });
}

export function throwIfUniqueConflict(error: any, message: string): void {
  const code = error?.code ?? error?.cause?.code ?? '';
  const msg = `${error?.message ?? ''} ${error?.cause?.message ?? ''}`;
  if (
    code === 'SQLITE_CONSTRAINT' ||
    code === 'SQLITE_CONSTRAINT_UNIQUE' ||
    code === '23505' ||
    /UNIQUE constraint failed|duplicate key value/i.test(msg)
  ) {
    throw new ConflictException(message);
  }
}

export function isIsoDateString(value: string): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
