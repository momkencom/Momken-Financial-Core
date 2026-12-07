import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { RbacService } from './rbac.service';

const installationId='11111111-1111-4111-8111-111111111111';
const companyId='22222222-2222-4222-8222-222222222222';
const adminId='33333333-3333-4333-8333-333333333333';
const actor={installationId,companyId,userId:adminId,username:'admin',sessionId:'session'};

describe('RbacService (Drizzle + SQLite integration)',()=>{
 let db:DatabaseService;let service:RbacService;let adminMembershipId:string;
 const oldEnv={nodeEnv:process.env.NODE_ENV,sqlitePath:process.env.MFC_SQLITE_PATH};
 beforeEach(async()=>{
  process.env.NODE_ENV='development';process.env.MFC_SQLITE_PATH=':memory:';db=new DatabaseService();service=new RbacService(db);
  const migration=readFileSync(`${process.cwd()}/drizzle/sqlite/0000_even_black_bolt.sql`,'utf8');
  for(const statement of migration.split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.db.run(sql.raw(statement));
  const t=db.schema as any;
  await db.db.insert(t.installations).values({id:installationId,name:'Test'});
  await db.db.insert(t.companies).values({id:companyId,installationId,code:'MAIN',name:'Main'});
  await db.db.insert(t.users).values([{id:adminId,installationId,username:'admin',normalizedUsername:'ADMIN',isActive:true},{id:'44444444-4444-4444-8444-444444444444',installationId,username:'user',normalizedUsername:'USER',isActive:true}]);
  const memberships=await db.db.insert(t.memberships).values([{installationId,companyId,userId:adminId},{installationId,companyId,userId:'44444444-4444-4444-8444-444444444444'}]).returning();
  adminMembershipId=memberships[0].id;
  await db.db.insert(t.roles).values({id:'55555555-5555-4555-8555-555555555555',installationId,companyId,name:'Administrator',isSystem:true});
  await db.db.insert(t.membershipRoles).values({installationId,companyId,membershipId:adminMembershipId,roleId:'55555555-5555-4555-8555-555555555555'});
  await db.db.insert(t.permissions).values([{code:'roles.manage',description:'Manage roles',module:'rbac'},{code:'roles.read',description:'Read roles',module:'rbac'},{code:'users.manage',description:'Manage users',module:'users'},{code:'rbac.permissions.read',description:'Read permissions',module:'rbac'}]);
  await db.db.insert(t.rolePermissions).values(['roles.manage','roles.read','users.manage','rbac.permissions.read'].map(permissionCode=>({installationId,companyId,roleId:'55555555-5555-4555-8555-555555555555',permissionCode})));
 });
 afterEach(async()=>{await db.onModuleDestroy();if(oldEnv.nodeEnv===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=oldEnv.nodeEnv;if(oldEnv.sqlitePath===undefined)delete process.env.MFC_SQLITE_PATH;else process.env.MFC_SQLITE_PATH=oldEnv.sqlitePath;});
 it('creates and lists company-scoped roles with their permissions',async()=>{const role=await service.createRole(actor,'Finance');expect(role.name).toBe('Finance');expect((await service.listRoles(actor)).map((r:any)=>r.name)).toContain('Finance');});
 it('rejects permission changes on system roles',async()=>{await expect(service.replaceRolePermissions(actor,'55555555-5555-4555-8555-555555555555',[])).rejects.toBeInstanceOf(ForbiddenException);});
 it('replaces permissions only with registered codes and preserves the API response shape',async()=>{const role=await service.createRole(actor,'Finance');const updated=await service.replaceRolePermissions(actor,role.id,['roles.read']);expect(updated.permissions[0].permission.code).toBe('roles.read');await expect(service.replaceRolePermissions(actor,role.id,['unknown.permission'])).rejects.toThrow();});
 it('does not allow deactivating the actor own membership',async()=>{await expect(service.setMembershipActive(actor,adminMembershipId,false)).rejects.toBeInstanceOf(ForbiddenException);});
 it('prevents assigning roles to the actor own membership',async()=>{await expect(service.setMembershipRoles(actor,adminMembershipId,[])).rejects.toBeInstanceOf(ForbiddenException);});
 it('requires all active members to enroll before company MFA becomes mandatory',async()=>{await expect(service.setCompanyMfaRequired(actor,true)).rejects.toBeInstanceOf(ConflictException);});
 it('does not let a delegated role manager remove or grant Administrator access',async()=>{const t=db.schema as any;const [managerRole]=await db.db.insert(t.roles).values({installationId,companyId,name:'Role Manager'}).returning();const [managerMembership]=await db.db.select().from(t.memberships).where(sql`${t.memberships.userId} = '44444444-4444-4444-8444-444444444444'`);await db.db.insert(t.membershipRoles).values({installationId,companyId,membershipId:managerMembership.id,roleId:managerRole.id});await db.db.insert(t.rolePermissions).values({installationId,companyId,roleId:managerRole.id,permissionCode:'roles.manage'});const manager={...actor,userId:'44444444-4444-4444-8444-444444444444'};await expect(service.setMembershipRoles(manager,adminMembershipId,[])).rejects.toBeInstanceOf(ForbiddenException);await expect(service.setMembershipRoles(manager,managerMembership.id,['55555555-5555-4555-8555-555555555555'])).rejects.toBeInstanceOf(ForbiddenException);});
});
