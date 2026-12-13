import { NextResponse } from 'next/server';
import { requireAdmin, type AuthContext } from '@/lib/auth';

export async function readAdmin(request: Request): Promise<{ auth: AuthContext } | { response: NextResponse }> {
  try {
    const auth = await requireAdmin(request);
    return { auth };
  } catch (error: any) {
    const status = String(error?.message || '').startsWith('UNAUTHORIZED') ? 401 : 403;
    return {
      response: NextResponse.json({ error: status === 401 ? 'Unauthorized' : 'Forbidden' }, { status }),
    };
  }
}

export function isAuth(result: { auth: AuthContext } | { response: NextResponse }): result is { auth: AuthContext } {
  return 'auth' in result;
}
