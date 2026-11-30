import { Coque } from "@/components/coque";
import { prisma } from "@/server/db";
import { contextePage } from "@/server/page";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, pathname, flashes, nonce } = await contextePage();
  const [demandesEnCours, operateurs] = await Promise.all([
    prisma.request.count({ where: { status: { in: ["a_qualifier", "en_validation"] } } }),
    prisma.operator.findMany({
      where: { website: { not: null }, NOT: { website: "" } },
      select: { name: true, website: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return (
    <Coque
      user={user}
      pathname={pathname}
      flashes={flashes}
      nonce={nonce}
      demandesEnCours={demandesEnCours}
      operateurs={operateurs}
    >
      {children}
    </Coque>
  );
}
