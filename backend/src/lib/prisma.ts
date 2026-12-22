import { PrismaClient } from '@prisma/client';

// Un solo client per processo: ogni PrismaClient apre un proprio gruppo di connessioni al database
export const prisma = new PrismaClient();
