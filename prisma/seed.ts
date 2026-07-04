import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const club = await prisma.club.upsert({
    where: { id: 'sample-club' },
    update: {},
    create: {
      id: 'sample-club',
      name: 'Sample Gun Club',
      region: 'Midwest',
    },
  });

  const englishSporting = await prisma.discipline.upsert({
    where: { code: 'english-sporting' },
    update: {},
    create: {
      name: 'English Sporting',
      code: 'english-sporting',
      description: 'Traditional English sporting clays format.',
    },
  });

  const format100 = await prisma.competitionFormat.upsert({
    where: { id: 'format-english-sporting-100' },
    update: {},
    create: {
      id: 'format-english-sporting-100',
      disciplineId: englishSporting.id,
      name: '100-bird Standard',
      totalTargets: 100,
      standCount: 13,
      defaultTargetsPerStand: 8,
    },
  });

  console.log({ club: club.name, discipline: englishSporting.name, format: format100.name });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
