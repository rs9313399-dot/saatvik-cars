import type { MetadataRoute } from 'next';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = 'https://saatvikcars.in';
  const cars = await db.car.findMany({
    where: {
      active: true,
      OR: [{ status: null }, { status: 'available' }, { status: 'reserved' }],
    },
    select: { slug: true, updatedAt: true },
    orderBy: { updatedAt: 'desc' },
  });

  return [
    { url: `${base}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${base}/privacy`, changeFrequency: 'monthly', priority: 0.4 },
    ...cars.map((car) => ({
      url: `${base}/cars/${encodeURIComponent(car.slug)}`,
      lastModified: car.updatedAt,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
  ];
}
