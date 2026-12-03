import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthenticatedAdmin } from '@/lib/auth';
import { getCarStatus, isCarStatus, parseImagePaths, parseStoredImagePaths, recordCarStatusChange } from '@/lib/inventory';
import type { CarStatus } from '@/lib/types';

// GET /api/cars/[id] - Get single car by ID or slug, increment views
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const car = await db.car.findFirst({
      where: {
        active: true,
        OR: [{ id }, { slug: id }],
      },
    });

    if (!car) {
      return NextResponse.json({ error: 'Car not found' }, { status: 404 });
    }

    // Increment views
    await db.car.update({
      where: { id: car.id },
      data: { views: { increment: 1 } },
    });

    return NextResponse.json({
      car: {
        ...car,
        images: parseStoredImagePaths(car.images),
        views: car.views + 1,
      },
    });
  } catch (error) {
    console.error('Car detail error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// PUT /api/cars/[id] - Update car (requires auth)
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await getAuthenticatedAdmin(request);
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();

    const existingCar = await db.car.findUnique({ where: { id } });
    if (!existingCar) {
      return NextResponse.json({ error: 'Car not found' }, { status: 404 });
    }

    if (body.active !== undefined && typeof body.active !== 'boolean') {
      return NextResponse.json({ error: 'Active must be a boolean.' }, { status: 400 });
    }
    const requestedStatus = body.status;
    if (requestedStatus !== undefined && !isCarStatus(requestedStatus)) {
      return NextResponse.json({ error: 'Invalid vehicle status.' }, { status: 400 });
    }
    if (body.statusNote !== undefined && (typeof body.statusNote !== 'string' || body.statusNote.length > 500)) {
      return NextResponse.json({ error: 'Status note must be 500 characters or fewer.' }, { status: 400 });
    }
    const parsedImages = body.images === undefined ? undefined : parseImagePaths(body.images);
    if (parsedImages === null) {
      return NextResponse.json(
        { error: 'Images must contain no more than 20 valid image paths.' },
        { status: 400 },
      );
    }
    const submittedImages = parsedImages;

    const updateData: Record<string, unknown> = {};

    const allowedFields = [
      'name', 'brand', 'model', 'year', 'price', 'fuelType',
      'transmission', 'kmDriven', 'ownerType', 'location',
      'description', 'tags', 'contactPhone', 'carNumber', 'color', 'insurance', 'rto', 'sunroof', 'finance', 'bodyType', 'images', 'active',
      'status',
    ];

    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        if (field === 'year' || field === 'price' || field === 'kmDriven') {
          const value = Number(body[field]);
          if (!Number.isSafeInteger(value) || value < 0) {
            return NextResponse.json({ error: `${field} must be a non-negative integer.` }, { status: 400 });
          }
          updateData[field] = value;
        } else if (field === 'images') {
          updateData[field] = JSON.stringify(submittedImages);
        } else if (field === 'active') {
          updateData[field] = body[field];
        } else if (field === 'status') {
          updateData[field] = body[field];
        } else if (field === 'tags') {
          // Handle tags as array or string
          if (Array.isArray(body[field])) {
            updateData[field] = body[field].join(',');
          } else {
            updateData[field] = body[field];
          }
        } else {
          updateData[field] = body[field];
        }
      }
    }

    const nextImages = submittedImages !== undefined
      ? submittedImages
      : parseStoredImagePaths(existingCar.images);
    if (!nextImages) {
      return NextResponse.json({ error: 'Images must contain no more than 20 valid image paths.' }, { status: 400 });
    }
    const currentStatus = getCarStatus(existingCar.status, existingCar.active);
    const statusChanged = body.status !== undefined || body.active !== undefined;
    const nextStatus: CarStatus = requestedStatus !== undefined
      ? requestedStatus
      : body.active !== undefined
        ? body.active ? 'available' : 'archived'
        : currentStatus;
    const nextActive = nextStatus === 'available' || nextStatus === 'reserved';
    const removesLastPhoto = Array.isArray(submittedImages)
      && submittedImages.length === 0
      && parseStoredImagePaths(existingCar.images).length > 0;

    if (
      nextActive &&
      nextImages.length === 0 &&
      ((statusChanged && nextStatus !== currentStatus) || removesLastPhoto)
    ) {
      return NextResponse.json(
        { error: 'Please upload real car photos before publishing this listing.' },
        { status: 400 }
      );
    }

    if (statusChanged) {
      updateData.status = nextStatus;
      updateData.active = nextActive;
    }

    // Regenerate slug if name changed
    if (body.name && body.name !== existingCar.name) {
      const baseSlug = body.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

      let slug = baseSlug;
      let slugCounter = 1;

      while (await db.car.findFirst({ where: { slug, id: { not: id } } })) {
        slug = `${baseSlug}-${slugCounter}`;
        slugCounter++;
      }

      updateData.slug = slug;
    }

    const car = await db.$transaction(async (transaction) => {
      const updated = await transaction.car.update({
        where: { id },
        data: updateData,
      });
      if (statusChanged && nextStatus !== currentStatus) {
        await recordCarStatusChange(transaction, {
          carId: id,
          actorId: admin.id,
          fromStatus: currentStatus,
          toStatus: nextStatus,
          note: typeof body.statusNote === 'string' ? body.statusNote : '',
        });
      }
      await transaction.adminActivity.create({
        data: { adminId: admin.id, action: 'car.updated', entityType: 'car', entityId: updated.id },
      });
      return updated;
    });

    return NextResponse.json({
      car: {
        ...car,
        images: parseStoredImagePaths(car.images),
      },
    });
  } catch (error) {
    console.error('Car update error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// DELETE /api/cars/[id] - Delete car (requires auth)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await getAuthenticatedAdmin(request);
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const existingCar = await db.car.findUnique({ where: { id } });
    if (!existingCar) {
      return NextResponse.json({ error: 'Car not found' }, { status: 404 });
    }

    await db.$transaction(async (transaction) => {
      await transaction.car.update({
        where: { id },
        data: { active: false, status: 'archived' },
      });
      if (getCarStatus(existingCar.status, existingCar.active) !== 'archived') {
        await recordCarStatusChange(transaction, {
          carId: id,
          actorId: admin.id,
          fromStatus: getCarStatus(existingCar.status, existingCar.active),
          toStatus: 'archived',
          note: 'Archived from inventory',
        });
      }
      await transaction.adminActivity.create({
        data: { adminId: admin.id, action: 'car.archived', entityType: 'car', entityId: id },
      });
    });

    return NextResponse.json({ success: true, message: 'Car archived' });
  } catch (error) {
    console.error('Car delete error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// PATCH /api/cars/[id] - Toggle active status (requires auth)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await getAuthenticatedAdmin(request);
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();

    if ((body.active === undefined || body.active === null) && body.status === undefined) {
      return NextResponse.json(
        { error: 'active or status field is required' },
        { status: 400 }
      );
    }

    if (body.active !== undefined && typeof body.active !== 'boolean') {
      return NextResponse.json({ error: 'Active must be a boolean.' }, { status: 400 });
    }
    const requestedStatus = body.status;
    if (requestedStatus !== undefined && !isCarStatus(requestedStatus)) {
      return NextResponse.json({ error: 'Invalid vehicle status.' }, { status: 400 });
    }
    if (body.statusNote !== undefined && (typeof body.statusNote !== 'string' || body.statusNote.length > 500)) {
      return NextResponse.json({ error: 'Status note must be 500 characters or fewer.' }, { status: 400 });
    }

    const existingCar = await db.car.findUnique({ where: { id } });
    if (!existingCar) {
      return NextResponse.json({ error: 'Car not found' }, { status: 404 });
    }

    const currentStatus = getCarStatus(existingCar.status, existingCar.active);
    const status: CarStatus = requestedStatus !== undefined
      ? requestedStatus
      : body.active ? 'available' : 'archived';
    const active = status === 'available' || status === 'reserved';

    if (active && status !== currentStatus && parseStoredImagePaths(existingCar.images).length === 0) {
      return NextResponse.json(
        { error: 'Please upload real car photos before publishing this listing.' },
        { status: 400 }
      );
    }

    const car = await db.$transaction(async (transaction) => {
      const updated = await transaction.car.update({
        where: { id },
        data: { active, status },
      });
      if (status !== currentStatus) {
        await recordCarStatusChange(transaction, {
          carId: id,
          actorId: admin.id,
          fromStatus: currentStatus,
          toStatus: status,
          note: typeof body.statusNote === 'string' ? body.statusNote : '',
        });
      }
      await transaction.adminActivity.create({
        data: { adminId: admin.id, action: 'car.status_changed', entityType: 'car', entityId: id },
      });
      return updated;
    });

    return NextResponse.json({
      car: {
        ...car,
        images: parseStoredImagePaths(car.images),
      },
    });
  } catch (error) {
    console.error('Car toggle active error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
