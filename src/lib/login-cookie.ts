// Where to send an organizer after sign-in. The sign-in returns to exactly
// /auth/callback (the address allowed in Supabase's Redirect URLs, with no
// query string), so the destination travels in this short-lived cookie.
export const NEXT_COOKIE = "mc_next";
