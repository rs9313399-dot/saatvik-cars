import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthenticatedAdmin } from '@/lib/auth';
import { isValidLeadDate, isValidLeadPhone, normalizeLeadPhoneForDuplicate } from '@/lib/leads';

const ALLOWED_TYPES = new Set(['test_drive', 'callback', 'general']);
const ALLOWED_STATUSES = new Set(['new', 'contacted', 'interested', 'negotiation', 'converted', 'lost']);

/**
 * POST /api/leads - Public submission endpoint.
 * Creates a new lead (test drive request, callback request, or general enquiry).
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);

    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'Invalid request body.' },
        { status: 400 }
      );
    }

    const {
      type = 'test_drive',
      name,
      email = '',
      phone,
      carId = '',
      carName = '',
      message = '',
      preferredDate = '',
    } = body as Record<string, unknown>;

    if (typeof name !== 'string' || !name.trim()) {
      return NextResponse.json(
        { error: 'Name is required.' },
        { status: 400 }
      );
    }

    if (typeof phone !== 'string' || !phone.trim()) {
      return NextResponse.json(
        { error: 'Phone number is required.' },
        { status: 400 }
      );
    }

    const normalizedType = typeof type === 'string' && ALLOWED_TYPES.has(type)
      ? type
      : null;
    const normalizedPhone = phone.replace(/\s+/g, '').trim();
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : null;
    const validPreferredDate = typeof preferredDate === 'string' && isValidLeadDate(preferredDate);
    const todayInIndia = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

    if (
      !normalizedType ||
      name.trim().length > 120 ||
      !isValidLeadPhone(normalizedPhone) ||
      normalizedEmail === null || normalizedEmail.length > 254 ||
      (normalizedEmail !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) ||
      typeof carId !== 'string' || carId.length > 64 ||
      typeof carName !== 'string' || carName.length > 160 ||
      typeof message !== 'string' || message.length > 1000 ||
      typeof preferredDate !== 'string' || preferredDate.length > 10 ||
      (preferredDate !== '' && !validPreferredDate) ||
      (normalizedType === 'test_drive' && (!preferredDate || preferredDate < todayInIndia))
    ) {
      return NextResponse.json(
        { error: 'Provide valid enquiry details, including a valid phone number and a current or future preferred date.' },
        { status: 400 }
      );
    }

    let resolvedCarName = carName.trim();
    if (carId) {
      const car = await db.car.findFirst({
        where: { id: carId, active: true },
        select: { id: true, name: true },
      });
      if (!car) {
        return NextResponse.json({ error: 'The selected vehicle is no longer available.' }, { status: 400 });
      }
      resolvedCarName = car.name;
    }

    const lead = await db.$transaction(async (transaction) => {
      const created = await transaction.lead.create({
        data: {
          type: normalizedType,
          source: carId ? 'vehicle_detail_page' : 'website',
          name: name.trim(),
          email: normalizedEmail,
          phone: normalizedPhone,
          carId,
          carName: resolvedCarName,
          message: message.trim(),
          preferredDate,
          status: 'new',
        },
      });
      await transaction.leadActivity.create({
        data: { leadId: created.id, action: 'created', detail: 'Enquiry received' },
      });
      return created;
    });

    return NextResponse.json(
      {
        message: 'Request received! Our team will call you within 24 hours.',
        leadId: lead.id,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Lead creation error:', error);
    return NextResponse.json(
      { error: 'Internal server error. Please try again later.' },
      { status: 500 }
    );
  }
}

/**
 * GET /api/leads - Admin-only. Returns all leads, newest first.
 * Supports optional `?type=` and `?status=` filters.
 */
export async function GET(request: NextRequest) {
  try {
    const admin = await getAuthenticatedAdmin(request);
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // --- Filters ---
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type')?.trim();
    const status = searchParams.get('status')?.trim();
    const includeArchived = searchParams.get('includeArchived') === 'true';
    const page = Number(searchParams.get('page') ?? '1');
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000) {
      return NextResponse.json({ error: 'Page must be a positive integer.' }, { status: 400 });
    }
    if (type && !ALLOWED_TYPES.has(type)) {
      return NextResponse.json({ error: 'Invalid lead type.' }, { status: 400 });
    }
    if (status && !ALLOWED_STATUSES.has(status)) {
      return NextResponse.json({ error: 'Invalid lead status.' }, { status: 400 });
    }
    const pageSize = 50;

    const where: { type?: string; status?: string; archivedAt?: Date | null } = {};
    if (!includeArchived) where.archivedAt = null;
    if (type) where.type = type;
    if (status) where.status = status;

    const dueAt = new Date();
    const [leads, count, recentPhones, admins, leadStatusCounts, totalLeadCount, followUpsDue] = await Promise.all([
      db.lead.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          assignedAdmin: { select: { id: true, username: true } },
          followUps: {
            orderBy: { dueAt: 'asc' },
            select: { id: true, status: true, dueAt: true, note: true, assignedAdminId: true },
          },
          activities: {
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: { id: true, action: true, detail: true, createdAt: true, actor: { select: { username: true } } },
          },
        },
      }),
      db.lead.count({ where }),
      db.lead.findMany({
        where: { createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
        select: { id: true, phone: true },
      }),
      db.admin.findMany({ select: { id: true, username: true }, orderBy: { username: 'asc' } }),
      db.lead.groupBy({
        by: ['status'],
        where: { archivedAt: null },
        _count: { _all: true },
      }),
      db.lead.count(),
      db.leadFollowUp.count({
        where: { status: 'pending', dueAt: { lte: dueAt }, lead: { archivedAt: null } },
      }),
    ]);

    const phoneCounts = new Map<string, number>();
    for (const lead of recentPhones) {
      const phone = normalizeLeadPhoneForDuplicate(lead.phone);
      if (phone.length < 7) continue;
      phoneCounts.set(phone, (phoneCounts.get(phone) ?? 0) + 1);
    }
    const duplicateIds = new Set(
      recentPhones
        .filter((lead) => (phoneCounts.get(normalizeLeadPhoneForDuplicate(lead.phone)) ?? 0) > 1)
        .map((lead) => lead.id),
    );
    const leadsWithDuplicateFlag = leads.map((lead) => ({
      ...lead,
      possibleDuplicate: duplicateIds.has(lead.id),
    }));
    const statusCounts = new Map(leadStatusCounts.map((row) => [row.status, row._count._all]));
    const activeLeadCount = leadStatusCounts.reduce((total, row) => total + row._count._all, 0);
    const convertedLeads = statusCounts.get('converted') ?? 0;

    return NextResponse.json({
      leads: leadsWithDuplicateFlag,
      count,
      admins,
      page,
      pageSize,
      stats: {
        total: totalLeadCount,
        new: statusCounts.get('new') ?? 0,
        followUpsDue,
        interested: statusCounts.get('interested') ?? 0,
        converted: convertedLeads,
        lost: statusCounts.get('lost') ?? 0,
        conversionRate: activeLeadCount ? Math.round((convertedLeads / activeLeadCount) * 100) : 0,
      },
    });
  } catch (error) {
    console.error('Lead list error:', error);
    return NextResponse.json(
      { error: 'Internal server error.' },
      { status: 500 }
    );
  }
}
