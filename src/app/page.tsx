import Image from "next/image";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { APP_DESCRIPTION, APP_NAME, LOGO_PATH } from "@/config/brand";

// Placeholder landing page. A real marketing page arrives in a later part.
export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <Image src={LOGO_PATH} alt="" width={48} height={48} priority />
      <h1 className="text-3xl font-semibold tracking-tight">{APP_NAME}</h1>
      <p className="text-muted-foreground">{APP_DESCRIPTION}</p>
      <div className="flex gap-3">
        {/* Links styled as buttons: they navigate, so they stay links. */}
        <Link href="/signup" className={buttonVariants()}>
          Get started
        </Link>
        <Link href="/login" className={buttonVariants({ variant: "outline" })}>
          Log in
        </Link>
      </div>
    </main>
  );
}
