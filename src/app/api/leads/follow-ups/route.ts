import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthenticatedAdmin } from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    const admin = await getAuthenticatedAdmin(request);
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const { leadId, note = '', dueAt, assignedAdminId } = body as Record<string, unknown>;
    if (typeof leadId !== 'string' || !leadId.trim() || typeof note !== 'string' || !note.trim() || note.length > 2000) {
      return NextResponse.json({ error: 'Lead id and a follow-up note of at most 2,000 characters are required.' }, { status: 400 });
    }

    const hasDueAt = dueAt !== undefined && dueAt !== null && dueAt !== '';
    const dueAtDate = hasDueAt && typeof dueAt === 'string' ? new Date(dueAt) : null;
    if (hasDueAt && (!dueAtDate || Number.isNaN(dueAtDate.getTime()))) {
      return NextResponse.json({ error: 'Provide a valid follow-up date.' }, { status: 400 });
    }

    const assignee = assignedAdminId === undefined ? admin.id : assignedAdminId;
    if (assignee !== null && typeof assignee !== 'string') {
      return NextResponse.json({ error: 'Assignee must be an admin id or null.' }, { status: 400 });
    }
    if (
      typeof assignee === 'string' &&
      !(await db.admin.findUnique({ where: { id: assignee }, select: { id: true } }))
    ) {
      return NextResponse.json({ error: 'Assignee was not found.' }, { status: 400 });
    }

    const lead = await db.lead.findUnique({
      where: { id: leadId },
      select: { id: true, archivedAt: true },
    });
    if (!lead || lead.archivedAt) {
      return NextResponse.json({ error: 'Active lead not found.' }, { status: 404 });
    }

    const followUp = await db.$transaction(async (transaction) => {
      const created = await transaction.leadFollowUp.create({
        data: {
          leadId,
          assignedAdminId: assignee,
          dueAt: dueAtDate,
          note: note.trim(),
        },
      });
      await transaction.leadActivity.create({
        data: { leadId, actorId: admin.id, action: 'follow_up_created', detail: 'Follow-up scheduled' },
      });
      await transaction.adminActivity.create({
        data: { adminId: admin.id, action: 'lead.follow_up_created', entityType: 'lead', entityId: leadId },
      });
      return created;
    });

    return NextResponse.json({ followUp }, { status: 201 });
  } catch (error) {
    console.error('Lead follow-up creation error:', error);
    return NextResponse.json({ error: 'Unable to create follow-up.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await getAuthenticatedAdmin(request);
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const { followUpId, status } = body as Record<string, unknown>;
    if (
      typeof followUpId !== 'string' || !followUpId.trim() ||
      (status !== 'completed' && status !== 'cancelled')
    ) {
      return NextResponse.json({ error: 'Provide a follow-up id and a valid final status.' }, { status: 400 });
    }

    const existing = await db.leadFollowUp.findUnique({ where: { id: followUpId } });
    if (!existing) return NextResponse.json({ error: 'Follow-up not found.' }, { status: 404 });
    if (existing.status !== 'pending') {
      return NextResponse.json({ error: 'Only pending follow-ups can be updated.' }, { status: 409 });
    }

    const followUp = await db.$transaction(async (transaction) => {
      const updated = await transaction.leadFollowUp.update({
        where: { id: followUpId },
        data: { status, completedAt: status === 'completed' ? new Date() : null },
      });
      await transaction.leadActivity.create({
        data: {
          leadId: existing.leadId,
          actorId: admin.id,
          action: `follow_up_${status}`,
          detail: status === 'completed' ? 'Follow-up completed' : 'Follow-up cancelled',
        },
      });
      await transaction.adminActivity.create({
        data: { adminId: admin.id, action: `lead.follow_up_${status}`, entityType: 'lead', entityId: existing.leadId },
      });
      return updated;
    });

    return NextResponse.json({ followUp });
  } catch (error) {
    console.error('Lead follow-up update error:', error);
    return NextResponse.json({ error: 'Unable to update follow-up.' }, { status: 500 });
  }
}
