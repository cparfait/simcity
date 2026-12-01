/**
 * Limitation des pages publiques (port de publicRateAllow) : par compartiment et par
 * adresse, rafale de 20 appels en 5 minutes et 150 par jour. Un compte connecté n'est
 * jamais limité.
 */
import { prisma } from "@/server/db";

export async function appelPublicAutorise(
  compartiment: string,
  ip: string,
  connecte: boolean,
  rafale = 20,
  minutes = 5,
  jour = 150,
): Promise<boolean> {
  if (connecte) return true;
  try {
    const maintenant = Date.now();
    const [recents, total] = await Promise.all([
      prisma.rateLimit.count({
        where: { bucket: compartiment, ip, hitAt: { gt: new Date(maintenant - minutes * 60_000) } },
      }),
      prisma.rateLimit.count({
        where: { bucket: compartiment, ip, hitAt: { gt: new Date(maintenant - 86_400_000) } },
      }),
    ]);
    if (recents >= rafale || total >= jour) return false;
    await prisma.rateLimit.create({ data: { bucket: compartiment, ip } });
    // Purge opportuniste : au-delà de 24 h, les lignes ne servent plus.
    if (Math.random() < 0.02) {
      await prisma.rateLimit.deleteMany({
        where: { hitAt: { lt: new Date(maintenant - 86_400_000) } },
      });
    }
    return true;
  } catch {
    return true; // un compteur indisponible ne doit pas casser le formulaire public
  }
}
