import { connectDatabase, disconnectDatabase } from '../database/mongoose';
import { runInTransaction } from '../database/transaction';
import { AuditLog, Business, Role, StaffUser } from '../models';
import { ROLE_DEFAULT_PERMISSIONS, ROLE_KEYS, ROLE_LABELS } from '../modules/auth/auth.constants';
import { seedProvisionSchema } from '../modules/auth/auth.schemas';
import { hashPassword } from '../utils/password';

const readSeedInputFromEnv = () => {
  return seedProvisionSchema.safeParse({
    businessName: process.env.SEED_BUSINESS_NAME,
    businessCode: process.env.SEED_BUSINESS_CODE,
    ownerName: process.env.SEED_OWNER_NAME,
    ownerUsername: process.env.SEED_OWNER_USERNAME,
    ownerEmail: process.env.SEED_OWNER_EMAIL || undefined,
    ownerPhone: process.env.SEED_OWNER_PHONE,
    ownerPassword: process.env.SEED_OWNER_PASSWORD,
  });
};

const runSeed = async (): Promise<void> => {
  const isDryRun = process.argv.includes('--dry-run');
  const parsed = readSeedInputFromEnv();

  if (!parsed.success) {
    console.error('Missing or invalid seed environment variables:');
    console.error(parsed.error.flatten().fieldErrors);
    console.info(
      'Required: SEED_BUSINESS_NAME, SEED_BUSINESS_CODE, SEED_OWNER_NAME, SEED_OWNER_USERNAME, SEED_OWNER_PHONE, SEED_OWNER_PASSWORD (optional: SEED_OWNER_EMAIL).',
    );
    process.exitCode = 1;
    return;
  }

  const input = parsed.data;

  if (isDryRun) {
    console.info('[Seed:DryRun] Seed configuration validated successfully.');
    console.info(`  Business: ${input.businessName} (${input.businessCode})`);
    console.info(`  Owner:    ${input.ownerName} (@${input.ownerUsername})`);
    console.info(`  Roles:    ${ROLE_KEYS.join(', ')}`);
    return;
  }

  const connected = await connectDatabase(undefined, { autoIndex: false });
  if (!connected) {
    console.error('MONGODB_URI must be configured in server/.env before running the seed script.');
    process.exitCode = 1;
    return;
  }

  try {
    await runInTransaction(async (session) => {
      let business = await Business.findOne({ code: input.businessCode }).session(session);
      if (!business) {
        const [createdBiz] = await Business.create(
          [
            {
              name: input.businessName,
              code: input.businessCode,
              email: input.ownerEmail,
              phone: input.ownerPhone,
              status: 'ACTIVE',
            },
          ],
          { session },
        );
        business = createdBiz;
        console.info(`Created business: ${business.name} (${business.code})`);
      } else {
        console.info(`Business already exists: ${business.name} (${business.code})`);
      }

      let ownerRoleId = null;
      for (const roleKey of ROLE_KEYS) {
        const role = await Role.findOneAndUpdate(
          { businessId: business._id, key: roleKey },
          {
            $setOnInsert: {
              businessId: business._id,
              key: roleKey,
              name: ROLE_LABELS[roleKey],
              defaultPermissions: [...ROLE_DEFAULT_PERMISSIONS[roleKey]],
              isSystem: true,
            },
          },
          { new: true, upsert: true, session },
        );

        if (roleKey === 'OWNER') {
          ownerRoleId = role._id;
        }
      }

      if (!ownerRoleId) {
        throw new Error('Failed to resolve OWNER role during seed.');
      }

      const existingOwner = await StaffUser.findOne({
        businessId: business._id,
        username: input.ownerUsername,
      }).session(session);

      if (existingOwner) {
        console.info(`OWNER user "@${input.ownerUsername}" already exists for ${business.code}.`);
        return;
      }

      const passwordHash = await hashPassword(input.ownerPassword);
      const [ownerUser] = await StaffUser.create(
        [
          {
            businessId: business._id,
            roleId: ownerRoleId,
            fullName: input.ownerName,
            username: input.ownerUsername,
            email: input.ownerEmail,
            phone: input.ownerPhone,
            passwordHash,
            status: 'ACTIVE',
            passwordChangedAt: new Date(),
          },
        ],
        { session },
      );

      await AuditLog.create(
        [
          {
            businessId: business._id,
            staffUserId: ownerUser._id,
            category: 'STAFF',
            action: 'OWNER_PROVISIONED',
            entityType: 'StaffUser',
            entityId: ownerUser._id.toString(),
            details: `Initial OWNER account (@${ownerUser.username}) provisioned via CLI seed.`,
            metadata: { source: 'cli_seed' },
          },
        ],
        { session },
      );

      console.info(`Provisioned OWNER account "@${ownerUser.username}" for ${business.code}.`);
    });
  } finally {
    await disconnectDatabase();
  }
};

runSeed().catch((err: unknown) => {
  console.error('Seed script failed:', err instanceof Error ? err.message : 'Unknown error');
  process.exitCode = 1;
});
