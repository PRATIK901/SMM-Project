import { signInWithGoogle } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";

/**
 * Starts Google OAuth through a Server Action (works without JavaScript).
 * Google must be enabled in Supabase (Auth → Providers → Google).
 */
export function GoogleSignInButton({ next }: { next?: string | null }) {
  return (
    <form action={signInWithGoogle.bind(null, next ?? null)}>
      <Button type="submit" variant="outline" className="w-full">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4">
          <path
            fill="currentColor"
            d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1-3.22 0-5.85-2.67-5.85-5.96S8.78 6.26 12 6.26c1.83 0 3.06.78 3.76 1.45l2.56-2.47C16.67 3.7 14.55 2.75 12 2.75 6.89 2.75 2.75 6.89 2.75 12S6.89 21.25 12 21.25c5.34 0 8.88-3.75 8.88-9.04 0-.61-.07-1.07-.15-1.53z"
          />
        </svg>
        Continue with Google
      </Button>
    </form>
  );
}
