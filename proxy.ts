// Runs before every page: refreshes the Supabase session cookie and sends signed-out visitors to
// /sign-in. This is the optimistic check; pages and actions still verify the user themselves.
import {createServerClient} from '@supabase/ssr';
import {NextResponse, type NextRequest} from 'next/server';
import {originOf} from '@/lib/server/safe-next';

// /privacy: the public privacy notice; /api/meta/: Meta's signed callbacks (both for App Review).
const PUBLIC = ['/sign-in', '/auth/', '/api/health', '/privacy', '/api/meta/'];

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({request});
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(toSet, headers) {
        for (const {name, value} of toSet) request.cookies.set(name, value);
        response = NextResponse.next({request});
        for (const {name, value, options} of toSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });
  // Nothing may run between creating the client and this call (Supabase's rule: it refreshes the token).
  const {data} = await supabase.auth.getClaims();

  const path = request.nextUrl.pathname;
  if (!data?.claims && !PUBLIC.some(p => path === p || path.startsWith(p))) {
    return NextResponse.redirect(`${originOf(request.headers)}/sign-in?next=${encodeURIComponent(path + request.nextUrl.search)}`);
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
