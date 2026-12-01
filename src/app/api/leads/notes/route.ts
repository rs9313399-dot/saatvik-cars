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

    const { leadId, note } = body as Record<string, unknown>;
    if (typeof leadId !== 'string' || !leadId.trim() || typeof note !== 'string' || !note.trim() || note.length > 2000) {
      return NextResponse.json({ error: 'Lead id and a note of at most 2,000 characters are required.' }, { status: 400 });
    }

    if (!(await db.lead.findUnique({ where: { id: leadId }, select: { id: true } }))) {
      return NextResponse.json({ error: 'Lead not found.' }, { status: 404 });
    }

    const activity = await db.$transaction(async (transaction) => {
      const created = await transaction.leadActivity.create({
        data: { leadId, actorId: admin.id, action: 'note_added', detail: note.trim() },
      });
      await transaction.adminActivity.create({
        data: { adminId: admin.id, action: 'lead.note_added', entityType: 'lead', entityId: leadId },
      });
      return created;
    });

    return NextResponse.json({ activity }, { status: 201 });
  } catch (error) {
    console.error('Lead note creation error:', error);
    return NextResponse.json({ error: 'Unable to save lead note.' }, { status: 500 });
  }
}
