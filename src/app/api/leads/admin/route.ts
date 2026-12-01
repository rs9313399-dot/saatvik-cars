import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthenticatedAdmin } from '@/lib/auth';
import { isValidLeadPhone } from '@/lib/leads';

const ALLOWED_STATUSES = new Set(['new', 'contacted', 'interested', 'negotiation', 'converted', 'lost']);
const ALLOWED_SOURCES = new Set(['website', 'vehicle_detail_page', 'whatsapp', 'phone', 'manual']);
const ALLOWED_TYPES = new Set(['test_drive', 'callback', 'general']);

/**
 * POST /api/leads/admin - Create a lead recorded by an admin.
 */
export async function POST(request: NextRequest) {
  try {
    const admin = await getAuthenticatedAdmin(request);
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const { name, phone, email = '', carName = '', message = '', type = 'general', source = 'manual' } =
      body as Record<string, unknown>;
    const normalizedPhone = typeof phone === 'string' ? phone.trim().replace(/\s+/g, '') : '';
    if (
      typeof name !== 'string' || !name.trim() || name.trim().length > 120 ||
      typeof phone !== 'string' || !isValidLeadPhone(normalizedPhone) ||
      typeof email !== 'string' || typeof carName !== 'string' || typeof message !== 'string' ||
      typeof type !== 'string' || !ALLOWED_TYPES.has(type) ||
      typeof source !== 'string' || !ALLOWED_SOURCES.has(source) ||
      email.length > 254 || (email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) ||
      carName.length > 160 || message.length > 1000
    ) {
      return NextResponse.json({ error: 'Provide valid lead details.' }, { status: 400 });
    }

    const lead = await db.$transaction(async (transaction) => {
      const created = await transaction.lead.create({
        data: {
          name: name.trim(),
          phone: normalizedPhone,
          email: email.trim().toLowerCase(),
          carName: carName.trim(),
          message: message.trim(),
          type,
          source,
        },
      });
      await transaction.leadActivity.create({
        data: { leadId: created.id, actorId: admin.id, action: 'created', detail: 'Lead added by admin' },
      });
      await transaction.adminActivity.create({
        data: { adminId: admin.id, action: 'lead.created', entityType: 'lead', entityId: created.id },
      });
      return created;
    });

    return NextResponse.json({ lead }, { status: 201 });
  } catch (error) {
    console.error('Admin lead creation error:', error);
    return NextResponse.json({ error: 'Unable to create lead.' }, { status: 500 });
  }
}

/**
 * PATCH /api/leads/admin - Update a lead's status.
 * Body: { id, status?: 'new' | 'contacted' | 'interested' | 'negotiation' | 'converted' | 'lost' }
 */
export async function PATCH(request: NextRequest) {
  try {
    const admin = await getAuthenticatedAdmin(request);
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'Invalid request body.' },
        { status: 400 }
      );
    }

    const { id, status, assignedAdminId, archived } = body as Record<string, unknown>;

    if (!id || typeof id !== 'string' || !id.trim()) {
      return NextResponse.json(
        { error: 'Lead id is required.' },
        { status: 400 }
      );
    }

    if (
      status === undefined && assignedAdminId === undefined && archived === undefined ||
      status !== undefined && (typeof status !== 'string' || !ALLOWED_STATUSES.has(status))
    ) {
      return NextResponse.json(
        { error: 'Provide a valid status or assignee.' },
        { status: 400 }
      );
    }
    const validAssignee = assignedAdminId === undefined
      ? undefined
      : assignedAdminId === null || typeof assignedAdminId === 'string'
        ? assignedAdminId
        : undefined;
    if (assignedAdminId !== undefined && validAssignee === undefined) {
      return NextResponse.json({ error: 'Assignee must be an admin id or null.' }, { status: 400 });
    }
    if (archived !== undefined && typeof archived !== 'boolean') {
      return NextResponse.json({ error: 'Archived must be true or false.' }, { status: 400 });
    }
    if (
      typeof validAssignee === 'string' &&
      !(await db.admin.findUnique({ where: { id: validAssignee }, select: { id: true } }))
    ) {
      return NextResponse.json({ error: 'Assignee was not found.' }, { status: 400 });
    }

    const existing = await db.lead.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Lead not found.' }, { status: 404 });
    }

    const updated = await db.$transaction(async (transaction) => {
      const data: { status?: string; assignedAdminId?: string | null; archivedAt?: Date | null } = {};
      if (archived !== undefined) data.archivedAt = archived ? new Date() : null;
      if (typeof status === 'string') data.status = status;
      if (validAssignee !== undefined) data.assignedAdminId = validAssignee;
      let changed = false;
      const lead = await transaction.lead.update({ where: { id }, data });

      if (typeof status === 'string' && status !== existing.status) {
        changed = true;
        await transaction.leadActivity.create({
          data: {
            leadId: id,
            actorId: admin.id,
            action: status === 'converted' ? 'converted' : 'status_changed',
            detail: status,
          },
        });
      }
      if (validAssignee !== undefined && validAssignee !== existing.assignedAdminId) {
        changed = true;
        await transaction.leadActivity.create({
          data: {
            leadId: id,
            actorId: admin.id,
            action: 'assigned',
            detail: typeof validAssignee === 'string' ? 'Assigned to an admin' : 'Unassigned',
          },
        });
      }
      if (archived !== undefined && archived !== Boolean(existing.archivedAt)) {
        changed = true;
        await transaction.leadActivity.create({
          data: {
            leadId: id,
            actorId: admin.id,
            action: archived ? 'archived' : 'restored',
            detail: archived ? 'Lead archived' : 'Lead restored',
          },
        });
      }
      if (changed) {
        await transaction.adminActivity.create({
          data: {
            adminId: admin.id,
            action: archived === true ? 'lead.archived' : archived === false ? 'lead.restored' : 'lead.updated',
            entityType: 'lead',
            entityId: id,
          },
        });
      }
      return lead;
    });

    return NextResponse.json({ lead: updated });
  } catch (error) {
    console.error('Lead update error:', error);
    return NextResponse.json(
      { error: 'Internal server error.' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/leads/admin - Delete a lead.
 * Body: { id }
 */
export async function DELETE(request: NextRequest) {
  try {
    const admin = await getAuthenticatedAdmin(request);
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'Invalid request body.' },
        { status: 400 }
      );
    }

    const { id } = body as Record<string, unknown>;

    if (!id || typeof id !== 'string' || !id.trim()) {
      return NextResponse.json(
        { error: 'Lead id is required.' },
        { status: 400 }
      );
    }

    const existing = await db.lead.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Lead not found.' }, { status: 404 });
    }

    if (!existing.archivedAt) {
      await db.$transaction(async (transaction) => {
        await transaction.lead.update({ where: { id }, data: { archivedAt: new Date() } });
        await transaction.leadActivity.create({
          data: { leadId: id, actorId: admin.id, action: 'archived', detail: 'Lead archived' },
        });
        await transaction.adminActivity.create({
          data: { adminId: admin.id, action: 'lead.archived', entityType: 'lead', entityId: id },
        });
      });
    }

    return NextResponse.json({ success: true, archived: true });
  } catch (error) {
    console.error('Lead delete error:', error);
    return NextResponse.json(
      { error: 'Internal server error.' },
      { status: 500 }
    );
  }
}
