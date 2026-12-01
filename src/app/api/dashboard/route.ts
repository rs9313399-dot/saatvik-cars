import { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { checkAuth } from '@/lib/auth';
import { db } from '@/lib/db';

type TrendRow = { period: string; count: number };
type SalesTrendRow = TrendRow & { revenue: bigint };

function parseDate(value: string | null): Date | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
    ? null
    : date;
}

function defaultRange(granularity: 'month' | 'year') {
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(Date.UTC(
    end.getUTCFullYear() - (granularity === 'year' ? 4 : 0),
    end.getUTCMonth() - (granularity === 'month' ? 11 : 0),
    1,
  ));
  return { start, end };
}

function periodKey(date: Date, granularity: 'month' | 'year'): string {
  return granularity === 'year'
    ? String(date.getUTCFullYear())
    : date.toISOString().slice(0, 7);
}

function parseImages(value: string): string[] {
  try {
    const images: unknown = JSON.parse(value);
    return Array.isArray(images)
      ? images.filter((image): image is string => typeof image === 'string')
      : [];
  } catch {
    return [];
  }
}

export async function GET(request: NextRequest) {
  try {
    if (!(await checkAuth(request))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const granularity = searchParams.get('granularity') === 'year' ? 'year' : 'month';
    const defaults = defaultRange(granularity);
    const from = searchParams.has('from') ? parseDate(searchParams.get('from')) : defaults.start;
    const to = searchParams.has('to') ? parseDate(searchParams.get('to')) : defaults.end;

    if (!from || !to || from > to) {
      return NextResponse.json({ error: 'Provide a valid date range with from on or before to.' }, { status: 400 });
    }

    const maxRangeYears = granularity === 'year' ? 100 : 10;
    if (to.getTime() - from.getTime() > maxRangeYears * 366 * 24 * 60 * 60 * 1000) {
      return NextResponse.json({ error: `Date range cannot exceed ${maxRangeYears} years.` }, { status: 400 });
    }

    const endExclusive = new Date(to.getTime() + 24 * 60 * 60 * 1000);
    const dateFilter = { gte: from, lt: endExclusive };
    const format = granularity === 'year' ? 'YYYY' : 'YYYY-MM';
    const datePart = granularity;

    const [
      totalVehicles,
      availableVehicles,
      activeListings,
      inactiveListings,
      soldVehicleCount,
      reservedVehicles,
      totalEnquiries,
      newEnquiries,
      activeLeads,
      interestedLeads,
      convertedLeads,
      lostLeads,
      followUpsDue,
      sales,
      inventoryTrend,
      salesTrend,
      enquiryTrend,
      popularBrands,
      mostViewedVehicles,
      recentCars,
      recentLeads,
      recentSales,
    ] = await Promise.all([
      db.car.count(),
      db.car.count({ where: { active: true, OR: [{ status: 'available' }, { status: null }] } }),
      db.car.count({ where: { active: true } }),
      db.car.count({ where: { active: false } }),
      db.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(DISTINCT "carId") AS count
        FROM (
          SELECT "id" AS "carId" FROM "Car" WHERE "status" = 'sold'
          UNION ALL
          SELECT "carId" FROM "Sale"
        ) sold
      `,
      db.car.count({ where: { status: 'reserved' } }),
      db.lead.count({ where: { createdAt: dateFilter } }),
      db.lead.count({ where: { createdAt: dateFilter, status: 'new' } }),
      db.lead.count({ where: { createdAt: dateFilter, status: { in: ['new', 'contacted', 'interested', 'negotiation'] } } }),
      db.lead.count({ where: { createdAt: dateFilter, status: 'interested' } }),
      db.lead.count({ where: { createdAt: dateFilter, status: 'converted' } }),
      db.lead.count({ where: { createdAt: dateFilter, status: 'lost' } }),
      db.leadFollowUp.count({
        where: { status: 'pending', dueAt: { lte: new Date() }, lead: { archivedAt: null } },
      }),
      db.sale.aggregate({ where: { saleDate: dateFilter }, _count: { _all: true }, _sum: { salePrice: true } }),
      db.$queryRaw<TrendRow[]>(Prisma.sql`
        SELECT to_char(date_trunc(${datePart}, "createdAt"), ${format}) AS period,
               COUNT(*)::int AS count
        FROM "Car"
        WHERE "createdAt" >= ${from} AND "createdAt" < ${endExclusive}
        GROUP BY 1 ORDER BY 1
      `),
      db.$queryRaw<SalesTrendRow[]>(Prisma.sql`
        SELECT to_char(date_trunc(${datePart}, "saleDate"), ${format}) AS period,
               COUNT(*)::int AS count, COALESCE(SUM("salePrice"), 0)::bigint AS revenue
        FROM "Sale"
        WHERE "saleDate" >= ${from} AND "saleDate" < ${endExclusive}
        GROUP BY 1 ORDER BY 1
      `),
      db.$queryRaw<TrendRow[]>(Prisma.sql`
        SELECT to_char(date_trunc(${datePart}, "createdAt"), ${format}) AS period,
               COUNT(*)::int AS count
        FROM "Lead"
        WHERE "createdAt" >= ${from} AND "createdAt" < ${endExclusive}
        GROUP BY 1 ORDER BY 1
      `),
      db.car.groupBy({
        by: ['brand'],
        _count: { _all: true },
        _sum: { views: true },
        orderBy: { _sum: { views: 'desc' } },
        take: 5,
      }),
      db.car.findMany({
        where: { active: true },
        orderBy: { views: 'desc' },
        take: 5,
        select: { id: true, name: true, brand: true, price: true, views: true, images: true },
      }),
      db.car.findMany({ where: { createdAt: dateFilter }, orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, name: true, createdAt: true } }),
      db.lead.findMany({ where: { createdAt: dateFilter }, orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, name: true, createdAt: true } }),
      db.sale.findMany({ where: { saleDate: dateFilter }, orderBy: { saleDate: 'desc' }, take: 5, select: { id: true, carName: true, salePrice: true, saleDate: true } }),
    ]);

    const buckets = new Map<string, { inventoryAdded: number; sales: number; revenue: number; enquiries: number }>();
    const cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
    const lastPeriod = periodKey(to, granularity);
    while (periodKey(cursor, granularity) <= lastPeriod) {
      buckets.set(periodKey(cursor, granularity), { inventoryAdded: 0, sales: 0, revenue: 0, enquiries: 0 });
      if (granularity === 'year') cursor.setUTCFullYear(cursor.getUTCFullYear() + 1);
      else cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
    for (const row of inventoryTrend) {
      const bucket = buckets.get(row.period);
      if (bucket) bucket.inventoryAdded = row.count;
    }
    for (const row of salesTrend) {
      const bucket = buckets.get(row.period);
      if (bucket) {
        bucket.sales = row.count;
        bucket.revenue = Number(row.revenue);
      }
    }
    for (const row of enquiryTrend) {
      const bucket = buckets.get(row.period);
      if (bucket) bucket.enquiries = row.count;
    }

    const activity = [
      ...recentCars.map((item) => ({ id: item.id, type: 'inventory', title: `Listing added: ${item.name}`, occurredAt: item.createdAt })),
      ...recentLeads.map((item) => ({ id: item.id, type: 'enquiry', title: `Enquiry received from ${item.name}`, occurredAt: item.createdAt })),
      ...recentSales.map((item) => ({ id: item.id, type: 'sale', title: `Sale recorded: ${item.carName}`, occurredAt: item.saleDate })),
    ]
      .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
      .slice(0, 10)
      .map((item) => ({ ...item, occurredAt: item.occurredAt.toISOString() }));

    const response = NextResponse.json({
      range: { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), granularity },
      overview: {
        totalVehicles,
        availableVehicles,
        activeListings,
        inactiveListings,
        soldVehicles: Number(soldVehicleCount[0]?.count ?? BigInt(0)),
        reservedVehicles,
        totalEnquiries,
        newEnquiries,
        activeLeads,
        interestedLeads,
        convertedLeads,
        lostLeads,
        followUpsDue,
        conversionRate: totalEnquiries ? Math.round((convertedLeads / totalEnquiries) * 100) : 0,
        sales: sales._count._all,
        revenue: sales._sum.salePrice ?? 0,
      },
      series: Array.from(buckets, ([period, values]) => ({ period, ...values })),
      popularBrands: popularBrands.map((brand) => ({
        brand: brand.brand,
        listings: brand._count._all,
        views: brand._sum.views ?? 0,
      })),
      mostViewedVehicles: mostViewedVehicles.map((vehicle) => ({
        ...vehicle,
        images: parseImages(vehicle.images),
      })),
      activity,
    });

    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch (error) {
    console.error('Dashboard metrics error:', error);
    return NextResponse.json({ error: 'Unable to load dashboard metrics.' }, { status: 500 });
  }
}
