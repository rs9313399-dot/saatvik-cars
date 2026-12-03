import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { getAuthenticatedAdmin } from '@/lib/auth';
import { getCarStatus, isCarStatus, parseImagePaths, recordCarStatusChange } from '@/lib/inventory';

// GET /api/cars - List cars with filtering and sorting
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const all = searchParams.get('all') === 'true';
    const admin = all ? await getAuthenticatedAdmin(request) : null;
    const where: Prisma.CarWhereInput = {};
    const conditions: Prisma.CarWhereInput[] = [];

    if (!admin) {
      where.active = true;
    }
    const status = searchParams.get('status')?.trim();
    if (status) {
      if (!isCarStatus(status) || !admin) {
        return NextResponse.json({ error: 'Invalid or unauthorized status filter.' }, { status: 400 });
      }
      where.status = status;
    }

    const brand = searchParams.get('brand')?.trim();
    const model = searchParams.get('model')?.trim();
    const location = searchParams.get('location')?.trim();
    const search = searchParams.get('search')?.trim();
    const category = searchParams.get('category')?.trim().toLowerCase();
    const sort = searchParams.get('sort') || 'newest';
    const featured = searchParams.get('featured') === 'true';

    const parseNumber = (key: string, minimum: number, maximum = Number.MAX_SAFE_INTEGER) => {
      const value = searchParams.get(key);
      if (value === null) return { value: undefined, invalid: false };
      const parsed = Number(value);
      return {
        value: Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : undefined,
        invalid: !Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum,
      };
    };
    const minPrice = parseNumber('minPrice', 0);
    const maxPrice = parseNumber('maxPrice', 0);
    const minYear = parseNumber('minYear', 1900, 2100);
    const maxYear = parseNumber('maxYear', 1900, 2100);
    const minKm = parseNumber('minKm', 0);
    const maxKm = parseNumber('maxKm', 0);
    const pageValue = parseNumber('page', 1, 100000);
    const limitValue = parseNumber('limit', 1, 50);
    if ([minPrice, maxPrice, minYear, maxYear, minKm, maxKm, pageValue, limitValue].some((item) => item.invalid)) {
      return NextResponse.json({ error: 'One or more numeric filters are invalid.' }, { status: 400 });
    }
    if (
      (minPrice.value !== undefined && maxPrice.value !== undefined && minPrice.value > maxPrice.value) ||
      (minYear.value !== undefined && maxYear.value !== undefined && minYear.value > maxYear.value) ||
      (minKm.value !== undefined && maxKm.value !== undefined && minKm.value > maxKm.value)
    ) {
      return NextResponse.json({ error: 'Minimum filter values cannot exceed maximum values.' }, { status: 400 });
    }

    const multiValues = (key: string) => (searchParams.get(key) || '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    const fuelTypes = multiValues('fuelType');
    const transmissions = multiValues('transmission');
    const owners = multiValues('ownerType');

    if (brand) where.brand = { equals: brand, mode: 'insensitive' };
    if (model) where.model = { equals: model, mode: 'insensitive' };
    if (location) where.location = { equals: location, mode: 'insensitive' };
    if (fuelTypes.length) where.fuelType = { in: fuelTypes, mode: 'insensitive' };
    if (transmissions.length) where.transmission = { in: transmissions, mode: 'insensitive' };
    if (owners.length) where.ownerType = { in: owners, mode: 'insensitive' };

    if (minPrice.value !== undefined || maxPrice.value !== undefined) {
      where.price = { gte: minPrice.value, lte: maxPrice.value };
    }
    if (minYear.value !== undefined || maxYear.value !== undefined) {
      where.year = { gte: minYear.value, lte: maxYear.value };
    }
    if (minKm.value !== undefined || maxKm.value !== undefined) {
      where.kmDriven = { gte: minKm.value, lte: maxKm.value };
    }

    if (search) {
      conditions.push({
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { brand: { contains: search, mode: 'insensitive' } },
          { model: { contains: search, mode: 'insensitive' } },
        ],
      });
    }

    if (category) {
      const nameHas = (...terms: string[]): Prisma.CarWhereInput[] =>
        terms.map((term) => ({ name: { contains: term, mode: 'insensitive' } }));
      const categoryConditions: Record<string, Prisma.CarWhereInput[]> = {
        suv: nameHas('creta', 'brezza', 'fortuner', 'xuv', 'nexon', 'seltos', 'hector'),
        sedan: nameHas('city', 'c-class', '3 series', 'verna'),
        hatchback: nameHas('i20', 'swift', 'baleno'),
        muv: nameHas('xuv', 'innova', 'ertiga'),
        electric: [{ fuelType: { equals: 'Electric', mode: 'insensitive' } }, ...nameHas('ev')],
        luxury: [
          { brand: { in: ['BMW', 'Mercedes-Benz', 'Audi'], mode: 'insensitive' } },
          { price: { gte: 2500000 } },
        ],
      };
      if (categoryConditions[category]) {
        conditions.push({ OR: categoryConditions[category] });
      }
    }

    const tag = searchParams.get('tags')?.trim() || (featured ? 'featured' : '');
    if (tag) {
      conditions.push({
        OR: [
          { tags: { equals: tag, mode: 'insensitive' } },
          { tags: { startsWith: `${tag},`, mode: 'insensitive' } },
          { tags: { endsWith: `,${tag}`, mode: 'insensitive' } },
          { tags: { contains: `,${tag},`, mode: 'insensitive' } },
        ],
      });
    }
    if (conditions.length) where.AND = conditions;

    const orderBy: Prisma.CarOrderByWithRelationInput[] = (() => {
      switch (sort) {
        case 'price_asc': return [{ price: 'asc' }, { id: 'asc' }];
        case 'price_desc': return [{ price: 'desc' }, { id: 'asc' }];
        case 'km_asc': return [{ kmDriven: 'asc' }, { id: 'asc' }];
        case 'km_desc': return [{ kmDriven: 'desc' }, { id: 'asc' }];
        case 'year_asc': return [{ year: 'asc' }, { id: 'asc' }];
        case 'year_desc': return [{ year: 'desc' }, { id: 'asc' }];
        case 'oldest': return [{ createdAt: 'asc' }, { id: 'asc' }];
        case 'featured': return [{ featuredUntil: 'desc' }, { createdAt: 'desc' }];
        default: return [{ createdAt: 'desc' }, { id: 'asc' }];
      }
    })();

    const page = pageValue.value ?? 1;
    const limit = admin && all ? undefined : limitValue.value ?? 9;
    const offset = limit ? (page - 1) * limit : undefined;
    const facetConditions = [
      ...(!(admin && all) ? [Prisma.sql`"active" = true`] : []),
      ...(brand ? [Prisma.sql`"brand" ILIKE ${brand}`] : []),
    ];
    const facetWhere = facetConditions.length ? Prisma.join(facetConditions, ' AND ') : Prisma.sql`TRUE`;

    const [cars, total, totalActive, models, locations] = await Promise.all([
      db.car.findMany({ where, orderBy, ...(limit ? { skip: offset, take: limit } : {}) }),
      db.car.count({ where }),
      db.car.count({ where: { active: true } }),
      db.$queryRaw<Array<{ model: string }>>(Prisma.sql`
        SELECT DISTINCT "model" FROM "Car" WHERE ${facetWhere} ORDER BY "model"
      `),
      db.$queryRaw<Array<{ location: string }>>(Prisma.sql`
        SELECT DISTINCT "location" FROM "Car" WHERE ${facetWhere} ORDER BY "location"
      `),
    ]);

    const parsedCars = cars.map((car) => ({
      ...car,
      images: car.images ? JSON.parse(car.images) : [],
    }));

    return NextResponse.json({
      cars: parsedCars,
      total,
      totalActive,
      page,
      pages: limit ? Math.ceil(total / limit) : 1,
      models: models.map((item) => item.model).filter(Boolean),
      locations: locations.map((item) => item.location).filter(Boolean),
    });
  } catch (error) {
    console.error('Cars list error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// POST /api/cars - Create a new car
export async function POST(request: NextRequest) {
  try {
    const admin = await getAuthenticatedAdmin(request);
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const {
      name,
      brand,
      model,
      year,
      price,
      fuelType,
      transmission,
      kmDriven,
      ownerType,
      location,
      description,
      tags,
      contactPhone,
      carNumber,
      color,
      insurance,
      rto,
      sunroof,
      finance,
      bodyType,
      images,
      active,
      status,
    } = body;

    // Validate required fields
    if (!name || !brand || !model || !year || !price || !fuelType || !transmission || !kmDriven || !ownerType || !location || !description || !contactPhone) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      );
    }

    if (status !== undefined && !isCarStatus(status)) {
      return NextResponse.json({ error: 'Invalid vehicle status.' }, { status: 400 });
    }
    if (active !== undefined && typeof active !== 'boolean') {
      return NextResponse.json({ error: 'Active must be a boolean.' }, { status: 400 });
    }
    const nextStatus = status ?? (active === false ? 'archived' : 'available');
    const nextActive = nextStatus === 'available' || nextStatus === 'reserved';
    const imagePaths = images === undefined ? [] : parseImagePaths(images);

    if (!imagePaths) {
      return NextResponse.json(
        { error: 'Images must contain no more than 20 valid image paths.' },
        { status: 400 },
      );
    }

    if (nextActive && imagePaths.length === 0) {
      return NextResponse.json(
        { error: 'Please upload real car photos before publishing this listing.' },
        { status: 400 }
      );
    }

    // Generate unique slug from name
    const baseSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    let slug = baseSlug;
    let slugCounter = 1;

    while (await db.car.findFirst({ where: { slug } })) {
      slug = `${baseSlug}-${slugCounter}`;
      slugCounter++;
    }

    const car = await db.$transaction(async (transaction) => {
      const created = await transaction.car.create({
        data: {
        name,
        slug,
        brand,
        model,
        year: parseInt(String(year), 10),
        price: parseInt(String(price), 10),
        fuelType,
        transmission,
        kmDriven: parseInt(String(kmDriven), 10),
        ownerType,
        location,
        description,
        tags: Array.isArray(tags) ? tags.join(',') : (tags || ''),
        contactPhone,
        carNumber: carNumber || '',
        color: color || '',
        insurance: insurance || '',
        rto: rto || '',
        sunroof: sunroof || 'No',
        finance: finance || '',
        bodyType: bodyType || '',
        images: JSON.stringify(imagePaths),
        status: nextStatus,
        active: nextStatus === 'available' || nextStatus === 'reserved',
        },
      });
      await recordCarStatusChange(transaction, {
        carId: created.id,
        actorId: admin.id,
        fromStatus: null,
        toStatus: nextStatus,
        note: 'Listing created',
      });
      await transaction.adminActivity.create({
        data: { adminId: admin.id, action: 'car.created', entityType: 'car', entityId: created.id },
      });
      return created;
    });

    return NextResponse.json(
      {
        car: {
          ...car,
          images: car.images ? JSON.parse(car.images) : [],
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Car create error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
