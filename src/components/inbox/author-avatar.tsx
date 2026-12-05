import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

function initials(name: string | null) {
  const letters = (name ?? "")
    .split(/\s+/)
    .map((w) => w[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return letters || "?";
}

/** The author's from.profile_picture, or their initials. */
export function AuthorAvatar({
  name,
  picture,
  className,
}: {
  name: string | null;
  picture: string | null;
  className?: string;
}) {
  return (
    <Avatar className={cn("size-8", className)}>
      {picture ? <AvatarImage src={picture} alt="" /> : null}
      <AvatarFallback>{initials(name)}</AvatarFallback>
    </Avatar>
  );
}
