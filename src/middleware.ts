import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Check if the request is for the login or sign-up route
  const isAuthRoute =
    request.nextUrl.pathname === "/login" ||
    request.nextUrl.pathname === "/sign-up";

  if (isAuthRoute) {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error) {
      console.error("Supabase Auth Error:", error.message);
    }
    if (user) {
      console.log("Authenticated user, redirecting to home.");
      return NextResponse.redirect(new URL("/", process.env.NEXT_PUBLIC_BASE_URL));
    }
  }

  // If no `noteId` in the query string and the pathname is "/", check the user's newest note
  const { searchParams, pathname } = new URL(request.url);
  if (!searchParams.get("noteId") && pathname === "/") {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error) {
      console.error("Error getting user:", error.message);
      return NextResponse.redirect(new URL("/login", process.env.NEXT_PUBLIC_BASE_URL));
    }

    if (user) {
      console.log("Authenticated user found:", user.email);

      try {
        const newestNoteResponse = await fetch(
          `${process.env.NEXT_PUBLIC_BASE_URL}/api/fetch-newest-note?userId=${user.id}`
        );
        if (!newestNoteResponse.ok) {
          throw new Error(`Failed to fetch newest note: ${newestNoteResponse.statusText}`);
        }
        const { newestNoteId } = await newestNoteResponse.json();

        if (newestNoteId) {
          console.log("Redirecting to newest note:", newestNoteId);
          const url = request.nextUrl.clone();
          url.searchParams.set("noteId", newestNoteId);
          return NextResponse.redirect(url);
        } else {
          console.log("No newest note found, creating a new one...");
          const createNoteResponse = await fetch(
            `${process.env.NEXT_PUBLIC_BASE_URL}/api/create-new-note?userId=${user.id}`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
            }
          );
          if (!createNoteResponse.ok) {
            throw new Error(`Failed to create new note: ${createNoteResponse.statusText}`);
          }
          const { noteId } = await createNoteResponse.json();
          const url = request.nextUrl.clone();
          url.searchParams.set("noteId", noteId);
          return NextResponse.redirect(url);
        }
      } catch (error) {
        if (error instanceof Error) {
          console.error("Error in fetching or creating note:", error.message);
        } else {
          console.error("Error in fetching or creating note:", error);
        }
        return NextResponse.redirect(new URL("/error", process.env.NEXT_PUBLIC_BASE_URL));
      }
    }
  }

  return supabaseResponse;
}
