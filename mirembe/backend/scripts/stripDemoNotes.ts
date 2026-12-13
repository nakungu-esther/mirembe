import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const notes = await prisma.notification.findMany({
  where: {
    OR: [
      { title: { contains: 'demo', mode: 'insensitive' } },
      { message: { contains: 'demo', mode: 'insensitive' } },
    ],
  },
  select: { id: true, title: true, message: true },
});

for (const note of notes) {
  const title = note.title.replace(/\b[Dd]emo\s+/g, '');
  const message = note.message.replace(/\b[Dd]emo\s+/g, '');
  await prisma.notification.update({ where: { id: note.id }, data: { title, message } });
  console.log(`${note.title} -> ${title}`);
}

const requests = await prisma.supportRequest.findMany({
  where: {
    OR: [
      { title: { contains: 'demo', mode: 'insensitive' } },
      { description: { contains: 'demo', mode: 'insensitive' } },
    ],
  },
  select: { id: true, title: true },
});
console.log('requests', requests.length);

const reports = await prisma.publicReport.findMany({
  where: { description: { contains: 'demo', mode: 'insensitive' } },
  select: { id: true, referenceNumber: true },
});
console.log('reports', reports.map((r) => r.referenceNumber));

await prisma.$disconnect();
