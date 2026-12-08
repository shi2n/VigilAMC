import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const rawEmail = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!rawEmail || !EMAIL_PATTERN.test(rawEmail)) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    const existing = await (db as any).userProfile.findUnique({
      where: { email: rawEmail },
      select: {
        id: true,
        status: true,
      },
    });

    if (!existing) {
      return NextResponse.json({ exists: false });
    }

    if (existing.status === 'PENDING') {
      return NextResponse.json({
        exists: true,
        status: 'PENDING',
        message:
          'This email is already registered and awaiting admin approval. You can sign in once an administrator approves your account.',
      });
    }

    if (existing.status === 'SUSPENDED' || existing.status === 'INACTIVE') {
      return NextResponse.json({
        exists: true,
        status: existing.status,
        message:
          'An account with this email already exists and is currently suspended. Contact support for assistance.',
      });
    }

    return NextResponse.json({
      exists: true,
      status: existing.status || 'ACTIVE',
      message: 'An account with this email already exists. Please sign in instead.',
    });
  } catch (error) {
    console.error('Error in POST /api/auth/check-signup:', error);
    return NextResponse.json(
      { error: 'Could not verify email availability. Please try again.' },
      { status: 500 }
    );
  }
}
