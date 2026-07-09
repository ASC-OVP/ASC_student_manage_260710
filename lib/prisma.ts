import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function hasCurrentPrismaDelegates(client: PrismaClient | undefined) {
  return Boolean(client && "omrQuestionType" in client);
}

export const prisma = hasCurrentPrismaDelegates(globalForPrisma.prisma) ? globalForPrisma.prisma! : new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
