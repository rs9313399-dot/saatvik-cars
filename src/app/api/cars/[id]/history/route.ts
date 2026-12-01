import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthenticatedAdmin } from '@/lib/auth';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await getAuthenticatedAdmin(request);
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const car = await db.car.findUnique({ where: { id }, select: { id: true } });
    if (!car) return NextResponse.json({ error: 'Car not found' }, { status: 404 });

    const history = await db.carStatusHistory.findMany({
      where: { carId: id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        fromStatus: true,
        toStatus: true,
        note: true,
        createdAt: true,
        actor: { select: { username: true } },
      },
    });

    return NextResponse.json({ history });
  } catch (error) {
    console.error('Car status history error:', error);
    return NextResponse.json({ error: 'Unable to load vehicle history.' }, { status: 500 });
  }
}
