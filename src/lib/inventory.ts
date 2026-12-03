import type { Prisma } from '@prisma/client';
import type { CarStatus } from '@/lib/types';
import type { db } from '@/lib/db';

export const CAR_STATUSES = ['available', 'reserved', 'sold', 'archived'] as const;
export const MAX_CAR_IMAGES = 20;
export const MAX_CAR_IMAGE_SIZE_BYTES = 8 * 1024 * 1024;

export function isCarStatus(value: unknown): value is CarStatus {
  return value === 'available' || value === 'reserved' || value === 'sold' || value === 'archived';
}

export function getCarStatus(status: string | null, active: boolean): CarStatus {
  return isCarStatus(status) ? status : active ? 'available' : 'archived';
}

export function parseImagePaths(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > MAX_CAR_IMAGES) return null;
  const paths: string[] = [];
  for (const path of value) {
    if (typeof path !== 'string' || path.trim().length === 0 || path.length > 2048) return null;
    paths.push(path);
  }
  return paths;
}

export function parseStoredImagePaths(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    return parseImagePaths(JSON.parse(value)) ?? [];
  } catch {
    return [];
  }
}

export async function recordCarStatusChange(
  transaction: Pick<typeof db, 'carStatusHistory'>,
  input: {
    carId: string;
    actorId: string;
    fromStatus: CarStatus | null;
    toStatus: CarStatus;
    note?: string;
  },
): Promise<void> {
  const data = {
    carId: input.carId,
    actorId: input.actorId,
    fromStatus: input.fromStatus,
    toStatus: input.toStatus,
    note: input.note ?? '',
  } satisfies Prisma.CarStatusHistoryUncheckedCreateInput;

  await transaction.carStatusHistory.create({
    data,
  });
}
