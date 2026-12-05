import { ROLE_DEFAULT_ROUTES, ROLES, type Role } from "@smartinscription/shared";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { measurePerf } from "@/lib/perf";

const PROTECTED_PREFIXES: { prefix: string; allowedRoles: Role[] }[] = [
  { prefix: "/etudiant", allowedRoles: [ROLES.STUDENT] },
  { prefix: "/agent", allowedRoles: [ROLES.AGENT, ROLES.ADMIN] },
  { prefix: "/verification", allowedRoles: [ROLES.AGENT, ROLES.ADMIN] },
  { prefix: "/admin", allowedRoles: [ROLES.ADMIN] },
];

const AUTH_ROUTES = ["/connexion", "/inscription"];

function resolveRoleFromMetadata(
  appMeta: Record<string, unknown> | undefined,
  userMeta: Record<string, unknown> | undefined
): Role {
  const raw = appMeta?.role ?? userMeta?.role;
  if (raw === ROLES.ADMIN || raw === ROLES.AGENT || raw === ROLES.STUDENT) {
    return raw;
  }
  return ROLES.STUDENT;
}

/** Rafraîchit le cookie de session Supabase et applique la protection des routes par rôle. */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const pathname = request.nextUrl.pathname;

  const matchedProtected = PROTECTED_PREFIXES.find((entry) =>
    pathname.startsWith(entry.prefix)
  );

  // Gère proprement l'absence de configuration Supabase en local (Phase 0)
  if (!supabaseUrl || !supabaseAnonKey || supabaseUrl.includes("[YOUR-PROJECT-REF]")) {
    if (matchedProtected) {
      const url = request.nextUrl.clone();
      url.pathname = "/connexion";
      return NextResponse.redirect(url);
    }
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Rafraîchit la session si expirée et vérifie la présence d'une session localement sans
  // doubler l'appel réseau getUser() effectué par requireRole() dans le layout/page.
  const {
    data: { session },
  } = await measurePerf("auth", `proxy:getSession(${pathname})`, () =>
    supabase.auth.getSession()
  );
  const user = session?.user ?? null;

  if (!user && matchedProtected) {
    const url = request.nextUrl.clone();
    const hadSessionCookie = request.cookies
      .getAll()
      .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));
    url.pathname = "/connexion";
    url.searchParams.set("next", pathname);
    if (hadSessionCookie) {
      url.searchParams.set("raison", "session-expiree");
    }
    return NextResponse.redirect(url);
  }

  if (user) {
    const isAuthRoute = AUTH_ROUTES.some((route) => pathname.startsWith(route));

    if (isAuthRoute) {
      // Vérifie la session auprès de Supabase avant de rediriger hors de /connexion ou /inscription,
      // pour éviter toute boucle infinie si le cookie local est expiré ou révoqué.
      const {
        data: { user: verifiedUser },
        error: verifyError,
      } = await supabase.auth.getUser();

      if (
        !verifyError &&
        verifiedUser &&
        request.nextUrl.searchParams.get("raison") !== "session-expiree"
      ) {
        const verifiedRole = resolveRoleFromMetadata(
          verifiedUser.app_metadata,
          verifiedUser.user_metadata
        );
        const url = request.nextUrl.clone();
        url.pathname = ROLE_DEFAULT_ROUTES[verifiedRole];
        url.search = "";
        return NextResponse.redirect(url);
      }

      return supabaseResponse;
    }

    const role = resolveRoleFromMetadata(user.app_metadata, user.user_metadata);

    if (
      matchedProtected &&
      !pathname.startsWith("/verification/carte") &&
      !matchedProtected.allowedRoles.includes(role)
    ) {
      const url = request.nextUrl.clone();
      url.pathname = ROLE_DEFAULT_ROUTES[role];
      url.searchParams.set("raison", "acces-refuse");
      return NextResponse.redirect(url);
    }
  }

  return supabaseResponse;
}
