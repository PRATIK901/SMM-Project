import { InfoIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/**
 * Shown wherever media is picked for posts (the media library now, the post
 * composer later). Per-network limits come from each network's provider
 * (`validateMedia`), never from guesses.
 */
export function MediaRulesNote() {
  return (
    <Alert>
      <InfoIcon aria-hidden />
      <AlertTitle>Each network has its own media rules</AlertTitle>
      <AlertDescription>
        Social networks set their own limits on file type, size, length and
        dimensions. Files are posted exactly as uploaded: they aren&apos;t
        converted into a format a network accepts, so check a file meets the
        network&apos;s rules before you use it.
      </AlertDescription>
    </Alert>
  );
}
