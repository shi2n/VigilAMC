import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sendInquiryNotification } from '@/lib/email';
import { getCurrentUser } from '@/lib/auth';
import { isFounderOwner } from '@/lib/founderAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// In-memory rate limiter for serverless instance (max 10 requests per IP per 5 minutes)
const ipRequestMap = new Map<string, { count: number; expiresAt: number }>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = ipRequestMap.get(ip);
  if (!entry || entry.expiresAt < now) {
    ipRequestMap.set(ip, { count: 1, expiresAt: now + 5 * 60 * 1000 });
    return false;
  }
  if (entry.count >= 10) {
    return true;
  }
  entry.count++;
  return false;
}

export async function POST(request: Request) {
  try {
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'anonymous';
    if (isRateLimited(ip)) {
      return NextResponse.json(
        { error: 'Too many requests. Please wait a few minutes before trying again.' },
        { status: 429 }
      );
    }

    const body = await request.json();

    // Honeypot check for bots (if 'website' or 'botField' is filled, drop silently)
    if (body.website || body.botField) {
      return NextResponse.json({ success: true, message: 'Enquiry received successfully.' });
    }

    const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const hasValidEmail = Boolean(rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail));

    const name = (body.name || body.fullName || '').trim();
    const phone = (body.phone || '').trim();
    const phoneDigits = phone.replace(/[^0-9]/g, '');
    const hasValidPhone = phoneDigits.length >= 8;

    if (!hasValidEmail && !hasValidPhone) {
      return NextResponse.json(
        { error: 'Please enter a valid WhatsApp number or email address.' },
        { status: 400 }
      );
    }

    const email = hasValidEmail ? rawEmail : `WhatsApp lead (${phone})`;
    const company = (body.company || '').trim() || null;
    const state = (body.state || '').trim();
    const city = (body.city || '').trim();
    const locationString = [city, state].filter(Boolean).join(', ') || null;
    const type = (body.type || 'DEMO').trim(); // DEMO, CONTACT, QUICK_INQUIRY, NEWSLETTER
    const facilityType = (body.facilityType || '').trim() || null;
    const assetCount = (body.assetCount || body.buildingsCount || '').trim() || null;
    const preferredDate = (body.preferredDate || '').trim() || null;
    const preferredTime = (body.preferredTime || '').trim() || null;
    const rawMessage = (body.message || '').trim();
    const technicianCount = (body.technicianCount || '').trim();
    const trackingMethod = (body.trackingMethod || '').trim();
    const message =
      [
        rawMessage,
        state ? `State/UT: ${state}` : null,
        technicianCount ? `Technicians: ${technicianCount}` : null,
        trackingMethod ? `Current tracking method: ${trackingMethod}` : null,
      ]
        .filter(Boolean)
        .join(' | ') || null;
    const source = (body.source || 'Website Lead Form').trim();

    // Store in Supabase PostgreSQL via Prisma
    const enquiry = await (db as any).enquiry.create({
      data: {
        type,
        name: name || null,
        email,
        phone: phone || null,
        company,
        city: locationString,
        facilityType,
        assetCount,
        preferredDate,
        preferredTime,
        message,
        source,
        status: 'NEW',
      },
    });

    // Send email notification to admin
    sendInquiryNotification({
      name: name || undefined,
      company: company ? (locationString ? `${company} (${locationString})` : company) : (locationString || undefined),
      phone: phone || undefined,
      email,
      requirement: facilityType ? `${facilityType} (${assetCount || 'Standard'})` : (assetCount || undefined),
      message: message || undefined,
      submittedAt: enquiry.createdAt,
      source,
      type,
      preferredDate: preferredDate || undefined,
      preferredTime: preferredTime || undefined,
    }).catch((err) => console.error('Email dispatch background error:', err));

    return NextResponse.json({
      success: true,
      message: 'Thank you! Your request has been received. Our team will reach out shortly.',
      id: enquiry.id,
    });
  } catch (error: any) {
    console.error('Error saving enquiry:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to submit enquiry. Please try again or contact us directly.' },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  try {
    const auth = await getCurrentUser(request);
    if (!auth?.user?.email || !isFounderOwner(auth.user.email)) {
      return NextResponse.json({ error: 'Forbidden: Founder privileges required' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const type = searchParams.get('type');

    const where: any = {};
    if (status && status !== 'ALL') where.status = status;
    if (type && type !== 'ALL') where.type = type;

    const enquiries = await (db as any).enquiry.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return NextResponse.json({ enquiries });
  } catch (error: any) {
    console.error('Error fetching enquiries:', error);
    return NextResponse.json({ error: error.message || 'Forbidden' }, { status: 403 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await getCurrentUser(request);
    if (!auth?.user?.email || !isFounderOwner(auth.user.email)) {
      return NextResponse.json({ error: 'Forbidden: Founder privileges required' }, { status: 403 });
    }

    const body = await request.json();
    const { id, status } = body;

    const ALLOWED_ENQUIRY_STATUSES = ['NEW', 'CONTACTED', 'CONVERTED', 'ARCHIVED'];
    const normalizedStatus = typeof status === 'string' ? status.trim().toUpperCase() : '';
    if (!id || !ALLOWED_ENQUIRY_STATUSES.includes(normalizedStatus)) {
      return NextResponse.json({ error: 'Valid ID and status are required' }, { status: 400 });
    }

    const updated = await (db as any).enquiry.update({
      where: { id },
      data: { status: normalizedStatus },
    });

    return NextResponse.json({ success: true, enquiry: updated });
  } catch (error: any) {
    console.error('Error updating enquiry status:', error);
    return NextResponse.json({ error: error.message || 'Forbidden' }, { status: 403 });
  }
}

export async function PUT(request: Request) {
  return PATCH(request);
}

export async function DELETE(request: Request) {
  try {
    const auth = await getCurrentUser(request);
    if (!auth?.user?.email || !isFounderOwner(auth.user.email)) {
      return NextResponse.json({ error: 'Forbidden: Founder privileges required' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    let id = searchParams.get('id');

    if (!id) {
      const body = await request.json().catch(() => ({}));
      id = body?.id;
    }

    if (!id) {
      return NextResponse.json({ error: 'Enquiry ID is required' }, { status: 400 });
    }

    await (db as any).enquiry.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, deletedId: id });
  } catch (error: any) {
    console.error('Error deleting enquiry:', error);
    return NextResponse.json({ error: error.message || 'Failed to delete enquiry' }, { status: 500 });
  }
}
