import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  SESSION_COOKIE_NAME,
  isValidSessionCookieValue,
} from "@/lib/auth/redirects";

export default function RootRedirectPage() {
  const sessionCookie = cookies().get(SESSION_COOKIE_NAME)?.value;
  if (isValidSessionCookieValue(sessionCookie)) {
    redirect("/dashboard");
  }
  redirect("/login");
}
