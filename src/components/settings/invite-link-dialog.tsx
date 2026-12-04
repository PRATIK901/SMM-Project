"use client";

import { CopyIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { INVITATION_TTL_DAYS } from "@/lib/settings/invitations";

import { FormDialog } from "./form-dialog";

export interface IssuedLink {
  email: string;
  url: string;
  emailSent: boolean;
}

/**
 * Shows a freshly issued invitation link. It is shown only now: the server
 * stores just a hash of it.
 */
export function InviteLinkDialog({
  link,
  onClose,
}: {
  link: IssuedLink | null;
  onClose: () => void;
}) {
  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      toast.success("Invitation link copied.");
    } catch {
      toast.error("Couldn't copy. Select the link and copy it yourself.");
    }
  }

  return (
    <FormDialog
      open={link !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Invitation link"
      description={
        link?.emailSent
          ? `We emailed the invitation to ${link.email}. You can also copy the link below.`
          : `Email sending isn't set up yet. Copy this link and send it to ${link?.email ?? ""} yourself.`
      }
    >
      <Field>
        <FieldLabel htmlFor="invite-link">Link</FieldLabel>
        <div className="flex gap-2">
          <Input
            id="invite-link"
            readOnly
            value={link?.url ?? ""}
            onFocus={(e) => e.currentTarget.select()}
            aria-describedby="invite-link-description"
          />
          <Button type="button" variant="outline" onClick={copy}>
            <CopyIcon aria-hidden="true" />
            Copy
          </Button>
        </div>
        <FieldDescription id="invite-link-description">
          Only {link?.email} can use it, once. It expires in{" "}
          {INVITATION_TTL_DAYS} days. This link won&apos;t be shown again; you
          can renew it to get a new one.
        </FieldDescription>
      </Field>
      <DialogFooter showCloseButton />
    </FormDialog>
  );
}
