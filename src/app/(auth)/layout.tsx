import Image from "next/image";
import type { ReactNode } from "react";
import Link from "next/link";

import { APP_NAME, LOGO_PATH } from "@/config/brand";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-muted/40 p-6">
      <Link href="/" className="flex items-center gap-2 font-semibold">
        <Image src={LOGO_PATH} alt="" width={28} height={28} />
        {APP_NAME}
      </Link>
      {children}
    </main>
  );
}
