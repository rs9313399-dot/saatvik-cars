import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthenticatedAdmin } from '@/lib/auth';
import { getCarStatus, parseStoredImagePaths, recordCarStatusChange } from '@/lib/inventory';

export async function PATCH(request: NextRequest) {
  try {
    const admin = await getAuthenticatedAdmin(request);
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body: unknown = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Provide vehicle IDs and a target status.' }, { status: 400 });
    }

    const { ids, status, note } = body as {
      ids?: unknown;
      status?: unknown;
      note?: unknown;
    };
    if (
      !Array.isArray(ids) ||
      ids.length < 1 ||
      ids.length > 100 ||
      ids.some((id) => typeof id !== 'string' || id.length < 1 || id.length > 64) ||
      new Set(ids).size !== ids.length
    ) {
      return NextResponse.json({ error: 'Select between 1 and 100 unique vehicles.' }, { status: 400 });
    }
    if (status !== 'available' && status !== 'reserved' && status !== 'archived') {
      return NextResponse.json(
        { error: 'Bulk updates can set available, reserved, or archived status. Sold status must be set individually.' },
        { status: 400 },
      );
    }
    if (note !== undefined && (typeof note !== 'string' || note.length > 500)) {
      return NextResponse.json({ error: 'Status note must be 500 characters or fewer.' }, { status: 400 });
    }

    const cars = await db.car.findMany({ where: { id: { in: ids } } });
    if (cars.length !== ids.length) {
      return NextResponse.json({ error: 'One or more selected vehicles no longer exist.' }, { status: 404 });
    }
    const changedCars = cars.filter((car) => getCarStatus(car.status, car.active) !== status);
    if (status !== 'archived' && changedCars.some((car) => parseStoredImagePaths(car.images).length === 0)) {
      return NextResponse.json(
        { error: 'Every vehicle must have at least one valid photo before it can be made available or reserved.' },
        { status: 400 },
      );
    }

    const updated = await db.$transaction(async (transaction) => {
      let updatedCount = 0;
      for (const car of cars) {
        const fromStatus = getCarStatus(car.status, car.active);
        if (fromStatus === status) continue;

        await transaction.car.update({
          where: { id: car.id },
          data: { status, active: status === 'available' || status === 'reserved' },
        });
        await recordCarStatusChange(transaction, {
          carId: car.id,
          actorId: admin.id,
          fromStatus,
          toStatus: status,
          note: typeof note === 'string' ? note : '',
        });
        await transaction.adminActivity.create({
          data: { adminId: admin.id, action: 'car.status_changed', entityType: 'car', entityId: car.id },
        });
        updatedCount++;
      }
      return updatedCount;
    });

    return NextResponse.json({ updated, status });
  } catch (error) {
    console.error('Bulk car status update error:', error);
    return NextResponse.json({ error: 'Unable to update selected vehicles.' }, { status: 500 });
  }
}
