import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createPublicKey, KeyObject, verify } from 'node:crypto';
import { and, count, desc, eq } from 'drizzle-orm';
import { AuthenticatedSession } from '../auth/auth.service';
import { requireAnyPermission, writeCompanyAudit } from '../common/tenant-rbac';
import { DatabaseService } from '../database/database.service';

export type LicenseEvaluationState =
  | 'DEV_EVALUATION'
  | 'UNLICENSED'
  | 'ACTIVE'
  | 'GRACE_PERIOD'
  | 'EXPIRED'
  | 'INVALID_SIGNATURE';

export interface SignedLicensePayload {
  licenseId: string;
  installationId: string;
  customerName: string;
  edition: string;
  keyId: string;
  issuedAt: string;
  expiresAt: string;
  graceEndsAt?: string;
  maxCompanies: number;
  maxActiveUsers: number;
  features: string[];
}

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

export function parseEd25519PublicKey(rawKey: string): KeyObject {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    throw new ServiceUnavailableException('MFC_LICENSE_PUBLIC_KEY is not configured.');
  }
  if (trimmed.includes('BEGIN PUBLIC KEY')) {
    return createPublicKey(trimmed);
  }
  const normalizedB64 = trimmed.replace(/-/g, '+').replace(/_/g, '/');
  const buf = Buffer.from(normalizedB64, 'base64');
  if (buf.length === 32) {
    return createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, buf]),
      format: 'der',
      type: 'spki',
    });
  }
  return createPublicKey({ key: buf, format: 'der', type: 'spki' });
}

export function verifyEd25519LicenseSignature(
  payloadString: string,
  signatureInput: string,
  rawPublicKey: string,
): boolean {
  try {
    const publicKey = parseEd25519PublicKey(rawPublicKey);
    const sigNorm = signatureInput.trim().replace(/-/g, '+').replace(/_/g, '/');
    const signature = Buffer.from(sigNorm, 'base64');
    if (signature.length !== 64) return false;
    return verify(null, Buffer.from(payloadString, 'utf8'), publicKey, signature);
  } catch {
    return false;
  }
}

@Injectable()
export class LicensingService {
  constructor(private readonly database: DatabaseService) {}

  private get t(): any {
    return this.database.schema;
  }

  async getStatus(actor: AuthenticatedSession) {
    return this.database.withTenantScope(actor, async (tx) => {
      return this.evaluateInsideTx(tx, actor.installationId);
    });
  }

  async getHistory(actor: AuthenticatedSession) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['organization.read', 'roles.read', 'audit.read']);
      return tx
        .select({
          id: this.t.installationLicenses.id,
          licenseId: this.t.installationLicenses.licenseId,
          customerName: this.t.installationLicenses.customerName,
          edition: this.t.installationLicenses.edition,
          keyId: this.t.installationLicenses.keyId,
          issuedAt: this.t.installationLicenses.issuedAt,
          expiresAt: this.t.installationLicenses.expiresAt,
          graceEndsAt: this.t.installationLicenses.graceEndsAt,
          maxCompanies: this.t.installationLicenses.maxCompanies,
          maxActiveUsers: this.t.installationLicenses.maxActiveUsers,
          features: this.t.installationLicenses.features,
          isActive: this.t.installationLicenses.isActive,
          createdAt: this.t.installationLicenses.createdAt,
        })
        .from(this.t.installationLicenses)
        .where(eq(this.t.installationLicenses.installationId, actor.installationId))
        .orderBy(desc(this.t.installationLicenses.createdAt));
    });
  }

  async installLicense(
    actor: AuthenticatedSession,
    input: { payload: string; signature: string },
  ) {
    if (typeof input.payload !== 'string' || !input.payload.trim() || input.payload.length > 8192) {
      throw new BadRequestException('Signed license payload must be a valid non-empty JSON string.');
    }
    if (typeof input.signature !== 'string' || !input.signature.trim() || input.signature.length > 512) {
      throw new BadRequestException('Ed25519 signature is required.');
    }

    const configuredPublicKey = (process.env.MFC_LICENSE_PUBLIC_KEY ?? '').trim();
    if (!configuredPublicKey) {
      throw new ServiceUnavailableException('MFC_LICENSE_PUBLIC_KEY must be configured before installing a signed license.');
    }

    if (!verifyEd25519LicenseSignature(input.payload, input.signature, configuredPublicKey)) {
      throw new ForbiddenException('License Ed25519 signature verification failed.');
    }

    const parsed = this.parseAndValidatePayload(input.payload, actor.installationId);

    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['organization.manage', 'roles.manage']);

      await tx
        .update(this.t.installationLicenses)
        .set({ isActive: false })
        .where(
          and(
            eq(this.t.installationLicenses.installationId, actor.installationId),
            eq(this.t.installationLicenses.isActive, true),
          ),
        );

      const [existingSameId] = await tx
        .select({ id: this.t.installationLicenses.id })
        .from(this.t.installationLicenses)
        .where(
          and(
            eq(this.t.installationLicenses.installationId, actor.installationId),
            eq(this.t.installationLicenses.licenseId, parsed.licenseId),
          ),
        )
        .limit(1);

      if (existingSameId) {
        await tx
          .update(this.t.installationLicenses)
          .set({
            customerName: parsed.customerName,
            edition: parsed.edition,
            keyId: parsed.keyId,
            issuedAt: parsed.issuedAt,
            expiresAt: parsed.expiresAt,
            graceEndsAt: parsed.graceEndsAt,
            maxCompanies: parsed.maxCompanies,
            maxActiveUsers: parsed.maxActiveUsers,
            features: parsed.features,
            signedPayload: input.payload,
            signature: input.signature.trim(),
            installedByUserId: actor.userId,
            isActive: true,
          })
          .where(eq(this.t.installationLicenses.id, existingSameId.id));
      } else {
        await tx.insert(this.t.installationLicenses).values({
          installationId: actor.installationId,
          licenseId: parsed.licenseId,
          customerName: parsed.customerName,
          edition: parsed.edition,
          keyId: parsed.keyId,
          issuedAt: parsed.issuedAt,
          expiresAt: parsed.expiresAt,
          graceEndsAt: parsed.graceEndsAt,
          maxCompanies: parsed.maxCompanies,
          maxActiveUsers: parsed.maxActiveUsers,
          features: parsed.features,
          signedPayload: input.payload,
          signature: input.signature.trim(),
          installedByUserId: actor.userId,
          isActive: true,
        });
      }

      await writeCompanyAudit(tx, this.t, actor, 'licensing.entitlement.installed', {
        licenseId: parsed.licenseId,
        edition: parsed.edition,
        expiresAt: parsed.expiresAt.toISOString(),
        maxCompanies: parsed.maxCompanies,
        maxActiveUsers: parsed.maxActiveUsers,
      });

      return this.evaluateInsideTx(tx, actor.installationId);
    });
  }

  async assertEntitlementAvailable(
    tx: any,
    installationId: string,
    resource: 'company' | 'user',
  ): Promise<void> {
    const status = await this.evaluateInsideTx(tx, installationId);
    if (!status.hasInstalledLicense) {
      return;
    }
    if (status.state === 'INVALID_SIGNATURE') {
      throw new ForbiddenException('Installed license signature is invalid. Read and audit export remain available.');
    }
    if (status.state === 'EXPIRED') {
      throw new ForbiddenException('Installed license has expired past its grace window. Customer data read and export remain available.');
    }
    if (resource === 'company' && status.usage.companies >= status.entitlements.maxCompanies) {
      throw new ForbiddenException(
        `Company limit (${status.entitlements.maxCompanies}) reached for edition ${status.license?.edition}.`,
      );
    }
    if (resource === 'user' && status.usage.activeUsers >= status.entitlements.maxActiveUsers) {
      throw new ForbiddenException(
        `Active user limit (${status.entitlements.maxActiveUsers}) reached for edition ${status.license?.edition}.`,
      );
    }
  }

  private async evaluateInsideTx(tx: any, installationId: string) {
    const [companyCountRow] = await tx
      .select({ value: count() })
      .from(this.t.companies)
      .where(eq(this.t.companies.installationId, installationId));
    const [userCountRow] = await tx
      .select({ value: count() })
      .from(this.t.users)
      .where(and(eq(this.t.users.installationId, installationId), eq(this.t.users.isActive, true)));

    const usage = {
      companies: Number(companyCountRow?.value ?? 0),
      activeUsers: Number(userCountRow?.value ?? 0),
    };

    const [active] = await tx
      .select()
      .from(this.t.installationLicenses)
      .where(
        and(
          eq(this.t.installationLicenses.installationId, installationId),
          eq(this.t.installationLicenses.isActive, true),
        ),
      )
      .orderBy(desc(this.t.installationLicenses.createdAt))
      .limit(1);

    const configuredPublicKey = (process.env.MFC_LICENSE_PUBLIC_KEY ?? '').trim();
    if (!active) {
      const state: LicenseEvaluationState =
        process.env.NODE_ENV === 'production' && configuredPublicKey ? 'UNLICENSED' : 'DEV_EVALUATION';
      return {
        hasInstalledLicense: false,
        state,
        signatureVerified: false,
        writeOperationsAllowed: state === 'DEV_EVALUATION',
        readAndExportPreserved: true,
        usage,
        entitlements: {
          maxCompanies: 100,
          maxActiveUsers: 1000,
          features: ['organization', 'rbac', 'mfa_governance', 'ledger', 'reports', 'audit_export'],
        },
        license: null,
      };
    }

    const signatureVerified = configuredPublicKey
      ? verifyEd25519LicenseSignature(active.signedPayload, active.signature, configuredPublicKey)
      : false;
    const nowMs = Date.now();
    const expiresAtMs = new Date(active.expiresAt).getTime();
    const graceEndsAtMs = new Date(active.graceEndsAt).getTime();

    let state: LicenseEvaluationState;
    if (configuredPublicKey && !signatureVerified) {
      state = 'INVALID_SIGNATURE';
    } else if (nowMs <= expiresAtMs) {
      state = 'ACTIVE';
    } else if (nowMs <= graceEndsAtMs) {
      state = 'GRACE_PERIOD';
    } else {
      state = 'EXPIRED';
    }

    const features = Array.isArray(active.features)
      ? active.features
      : (() => {
          try {
            return JSON.parse(String(active.features || '[]'));
          } catch {
            return [];
          }
        })();

    return {
      hasInstalledLicense: true,
      state,
      signatureVerified,
      writeOperationsAllowed: state === 'ACTIVE' || state === 'GRACE_PERIOD',
      readAndExportPreserved: true,
      usage,
      entitlements: {
        maxCompanies: Number(active.maxCompanies),
        maxActiveUsers: Number(active.maxActiveUsers),
        features,
      },
      license: {
        licenseId: active.licenseId,
        customerName: active.customerName,
        edition: active.edition,
        keyId: active.keyId,
        issuedAt: new Date(active.issuedAt).toISOString(),
        expiresAt: new Date(active.expiresAt).toISOString(),
        graceEndsAt: new Date(active.graceEndsAt).toISOString(),
      },
    };
  }

  private parseAndValidatePayload(payloadString: string, expectedInstallationId: string) {
    let raw: SignedLicensePayload;
    try {
      raw = JSON.parse(payloadString) as SignedLicensePayload;
    } catch {
      throw new BadRequestException('License payload is not valid JSON.');
    }

    if (!raw || typeof raw !== 'object') {
      throw new BadRequestException('License payload must be a JSON object.');
    }
    if (raw.installationId !== expectedInstallationId) {
      throw new ForbiddenException('License installationId does not match this installation.');
    }
    const licenseId = typeof raw.licenseId === 'string' ? raw.licenseId.trim() : '';
    const customerName = typeof raw.customerName === 'string' ? raw.customerName.trim() : '';
    const edition = typeof raw.edition === 'string' ? raw.edition.trim() : '';
    const keyId = typeof raw.keyId === 'string' ? raw.keyId.trim() : '';
    if (!licenseId || licenseId.length > 120 || !customerName || customerName.length > 200 || !edition || edition.length > 64 || !keyId || keyId.length > 64) {
      throw new BadRequestException('License metadata fields (licenseId, customerName, edition, keyId) are invalid.');
    }

    const issuedAt = new Date(raw.issuedAt);
    const expiresAt = new Date(raw.expiresAt);
    const graceEndsAt = raw.graceEndsAt ? new Date(raw.graceEndsAt) : new Date(expiresAt.getTime() + 14 * 24 * 60 * 60 * 1000);
    if (
      Number.isNaN(issuedAt.getTime()) ||
      Number.isNaN(expiresAt.getTime()) ||
      Number.isNaN(graceEndsAt.getTime()) ||
      expiresAt <= issuedAt ||
      graceEndsAt < expiresAt
    ) {
      throw new BadRequestException('License timestamps (issuedAt, expiresAt, graceEndsAt) are invalid.');
    }

    const maxCompanies = Number(raw.maxCompanies);
    const maxActiveUsers = Number(raw.maxActiveUsers);
    if (!Number.isInteger(maxCompanies) || maxCompanies < 1 || maxCompanies > 10000) {
      throw new BadRequestException('maxCompanies must be an integer between 1 and 10000.');
    }
    if (!Number.isInteger(maxActiveUsers) || maxActiveUsers < 1 || maxActiveUsers > 1000000) {
      throw new BadRequestException('maxActiveUsers must be an integer between 1 and 1000000.');
    }

    const features = Array.isArray(raw.features)
      ? raw.features.filter((f): f is string => typeof f === 'string' && f.trim().length > 0).map((f) => f.trim())
      : [];

    return {
      licenseId,
      customerName,
      edition,
      keyId,
      issuedAt,
      expiresAt,
      graceEndsAt,
      maxCompanies,
      maxActiveUsers,
      features,
    };
  }
}
