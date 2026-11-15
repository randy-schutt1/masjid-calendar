"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { NEXT_COOKIE } from "@/lib/login-cookie";
import { createClient } from "@/lib/supabase/server";

export type LoginState = { error?: string; sentTo?: string };


async function prepare(formData: FormData) {
  const nextPath = String(formData.get("next") || "/admin");
  const safeNext = nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/admin";
  (await cookies()).set(NEXT_COOKIE, safeNext, { path: "/", maxAge: 60 * 60, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  const h = await headers();
  const origin = h.get("origin") ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  return `${origin}/auth/callback`;
}

export async function sendMagicLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = z.string().trim().toLowerCase().email().safeParse(formData.get("email"));
  if (!email.success) return { error: "Enter a valid email address." };
  const callback = await prepare(formData);
  const supabase = await createClient({ writeCookies: true }); // stores the PKCE verifier
  const { error } = await supabase.auth.signInWithOtp({ email: email.data, options: { emailRedirectTo: callback } });
  if (error) return { error: error.message };
  return { sentTo: email.data };
}

export async function signInWithGoogle(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const callback = await prepare(formData);
  const supabase = await createClient({ writeCookies: true });
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callback, queryParams: { prompt: "select_account" } },
  });
  if (error || !data.url) return { error: error?.message ?? "Google sign-in is not available right now." };
  redirect(data.url);
}
