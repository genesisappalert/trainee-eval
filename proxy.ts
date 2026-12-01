import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { auth } from '@/lib/auth';

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const session = await auth();
  const user = session?.user as { roles?: string[]; active?: boolean } | undefined;
  const roles = Array.isArray(user?.roles) ? user.roles : [];
  const isActive = user?.active !== false;

  if (!session?.user || !isActive || roles.length === 0) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('callbackUrl', pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (pathname.startsWith('/admin')) {
    const hasAdminOrViewer =
      roles.includes('superadmin') ||
      roles.includes('hr_admin') ||
      roles.includes('hr_viewer');
    if (!hasAdminOrViewer) {
      return NextResponse.redirect(new URL('/supervisor', request.url));
    }
  }

  if (pathname.startsWith('/supervisor')) {
    const canAccessSupervisor =
      roles.includes('supervisor') ||
      roles.includes('hr_admin') ||
      roles.includes('superadmin');
    if (!canAccessSupervisor) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*', '/supervisor/:path*'],
};
