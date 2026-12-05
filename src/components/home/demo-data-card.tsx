"use client";

import { toast } from "sonner";

import { clearDemoDataAction, loadDemoDataAction } from "@/app/app/actions";
import { ConfirmButton } from "@/components/settings/confirm-button";
import { useAction } from "@/components/settings/use-action";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

/** Home: offers demo data to an empty workspace, and removes it again. */
export function DemoDataCard({ loaded }: { loaded: boolean }) {
  const { pending, run } = useAction();

  if (loaded) {
    return (
      <Card className="max-w-md">
        <CardHeader>
          <CardTitle>
            <h2>Demo data is loaded</h2>
          </CardTitle>
          <CardDescription>
            Sample profiles, messages, posts, cases and listening topics are in
            the “Demo data” group. Remove them whenever you like; nothing else
            is touched.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ConfirmButton
            label="Clear demo data"
            variant="outline"
            title="Clear demo data?"
            description="This deletes the demo profiles with their messages and metrics, the demo posts, cases and listening topics, and the “Demo data” group."
            confirmLabel="Clear demo data"
            success="Demo data cleared."
            action={clearDemoDataAction}
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="max-w-md">
      <CardHeader>
        <CardTitle>
          <h2>Explore with demo data</h2>
        </CardTitle>
        <CardDescription>
          Adds a demo profile for every network with 90 days of messages, posts,
          metrics, a few cases and two listening topics, so you can try
          everything before connecting real accounts.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button
          disabled={pending}
          onClick={() =>
            run(loadDemoDataAction, {
              onSuccess: (data) => toast.success(data.message),
            })
          }
        >
          {pending ? "Loading demo data…" : "Load demo data"}
        </Button>
      </CardContent>
    </Card>
  );
}
