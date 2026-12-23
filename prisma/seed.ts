import { PrismaClient, SubscriptionStatus } from "@prisma/client";

const defaultPrisma = new PrismaClient();

export async function seedDatabase(prisma: PrismaClient = defaultPrisma) {
  const servicesData = [
    { id: 1, name: "Service 1", description: "Primary service category 1", isActive: true },
    { id: 2, name: "Service 2", description: "Primary service category 2", isActive: true },
    { id: 3, name: "Service 3", description: "Combined service category 3", isActive: true },
  ];

  for (const svc of servicesData) {
    await prisma.service.upsert({
      where: { id: svc.id },
      update: {
        name: svc.name,
        description: svc.description,
        isActive: svc.isActive,
      },
      create: svc,
    });

    await prisma.allocationRotation.upsert({
      where: { serviceId: svc.id },
      update: {},
      create: {
        serviceId: svc.id,
        lastProviderId: null,
      },
    });
  }

  const providersData = Array.from({ length: 8 }, (_, idx) => {
    const id = idx + 1;
    return {
      id,
      name: `Provider ${id}`,
      email: `provider${id}@prowider.test`,
      phone: `900000000${id}`,
      isActive: true,
    };
  });

  for (const prov of providersData) {
    await prisma.provider.upsert({
      where: { id: prov.id },
      update: {
        name: prov.name,
        email: prov.email,
        phone: prov.phone,
        isActive: prov.isActive,
      },
      create: prov,
    });
  }

  // Provider-Service mappings and mandatory flags:
  // Providers 1, 2, 3, 4 -> Service 1 (Provider 1 mandatory) & Service 3 (Providers 1, 4 mandatory)
  // Providers 5, 6, 7, 8 -> Service 2 (Provider 5 mandatory) & Service 3
  const providerServiceMappings: Array<{
    providerId: number;
    serviceId: number;
    isMandatory: boolean;
  }> = [
    // Service 1
    { providerId: 1, serviceId: 1, isMandatory: true },
    { providerId: 2, serviceId: 1, isMandatory: false },
    { providerId: 3, serviceId: 1, isMandatory: false },
    { providerId: 4, serviceId: 1, isMandatory: false },
    // Service 2
    { providerId: 5, serviceId: 2, isMandatory: true },
    { providerId: 6, serviceId: 2, isMandatory: false },
    { providerId: 7, serviceId: 2, isMandatory: false },
    { providerId: 8, serviceId: 2, isMandatory: false },
    // Service 3
    { providerId: 1, serviceId: 3, isMandatory: true },
    { providerId: 2, serviceId: 3, isMandatory: false },
    { providerId: 3, serviceId: 3, isMandatory: false },
    { providerId: 4, serviceId: 3, isMandatory: true },
    { providerId: 5, serviceId: 3, isMandatory: false },
    { providerId: 6, serviceId: 3, isMandatory: false },
    { providerId: 7, serviceId: 3, isMandatory: false },
    { providerId: 8, serviceId: 3, isMandatory: false },
  ];

  for (const mapping of providerServiceMappings) {
    await prisma.providerService.upsert({
      where: {
        providerId_serviceId: {
          providerId: mapping.providerId,
          serviceId: mapping.serviceId,
        },
      },
      update: {
        isMandatory: mapping.isMandatory,
      },
      create: mapping,
    });
  }

  // Initial active quota periods (10 leads) and initial subscription records
  const now = new Date();
  const periodEnd = new Date(now);
  periodEnd.setMonth(periodEnd.getMonth() + 1);

  for (const prov of providersData) {
    const existingQuota = await prisma.providerQuotaPeriod.findFirst({
      where: { providerId: prov.id },
    });

    if (!existingQuota) {
      await prisma.providerQuotaPeriod.create({
        data: {
          providerId: prov.id,
          quotaLimit: 10,
          usedLeads: 0,
          isActive: true,
          periodStart: now,
          periodEnd,
        },
      });
    }

    const existingSub = await prisma.subscription.findFirst({
      where: { providerId: prov.id },
    });

    if (!existingSub) {
      await prisma.subscription.create({
        data: {
          providerId: prov.id,
          status: SubscriptionStatus.INACTIVE,
        },
      });
    }
  }

  // Synchronize PostgreSQL sequences after explicit ID upserts
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Service"', 'id'), COALESCE((SELECT MAX(id) FROM "Service"), 1), true);`
  );
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Provider"', 'id'), COALESCE((SELECT MAX(id) FROM "Provider"), 1), true);`
  );
}

async function main() {
  await seedDatabase(defaultPrisma);
  console.log("Database seeded successfully: 3 services, 8 providers, initial quota periods of 10 leads.");
}

if (require.main === module) {
  main()
    .catch((err) => {
      console.error("Seed error:", err);
      process.exit(1);
    })
    .finally(async () => {
      await defaultPrisma.$disconnect();
    });
}
