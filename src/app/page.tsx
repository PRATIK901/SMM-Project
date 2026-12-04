import Image from "next/image";

import { APP_DESCRIPTION, APP_NAME, LOGO_PATH } from "@/config/brand";

// Placeholder landing page for the project skeleton. Replaced in a later part.
export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <Image src={LOGO_PATH} alt="" width={48} height={48} priority />
      <h1 className="text-3xl font-semibold tracking-tight">{APP_NAME}</h1>
      <p className="text-muted-foreground">{APP_DESCRIPTION}</p>
      <p className="text-sm text-muted-foreground">
        Project skeleton is running. Features arrive in later parts.
      </p>
    </main>
  );
}
