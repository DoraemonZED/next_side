import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { authCookieOptions } from '@/lib/auth';

export async function POST() {
  (await cookies()).set('session', '', { ...authCookieOptions(), expires: new Date(0) });
  return NextResponse.json({ message: '已登出' });
}
