import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthenticatedAdmin } from '@/lib/auth';

const CONTACT_ACTIONS = new Set(['phone_contact_recorded', 'whatsapp_contact_recorded']);

export async function POST(request: NextRequest) {
  try {
    const admin = await getAuthenticatedAdmin(request);
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const { leadId, action } = body as Record<string, unknown>;
    if (typeof leadId !== 'string' || !leadId.trim() || typeof action !== 'string' || !CONTACT_ACTIONS.has(action)) {
      return NextResponse.json({ error: 'Provide a lead id and a valid contact action.' }, { status: 400 });
    }

    if (!(await db.lead.findUnique({ where: { id: leadId }, select: { id: true } }))) {
      return NextResponse.json({ error: 'Lead not found.' }, { status: 404 });
    }

    const detail = action === 'phone_contact_recorded'
      ? 'Phone contact recorded by admin'
      : 'WhatsApp contact recorded by admin';
    const activity = await db.$transaction(async (transaction) => {
      const created = await transaction.leadActivity.create({
        data: { leadId, actorId: admin.id, action, detail },
      });
      await transaction.adminActivity.create({
        data: { adminId: admin.id, action: `lead.${action}`, entityType: 'lead', entityId: leadId },
      });
      return created;
    });

    return NextResponse.json({ activity }, { status: 201 });
  } catch (error) {
    console.error('Lead contact activity error:', error);
    return NextResponse.json({ error: 'Unable to record customer contact.' }, { status: 500 });
  }
}
