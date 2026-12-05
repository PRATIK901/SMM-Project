"use client";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  FileTextIcon,
  FilmIcon,
  GripVerticalIcon,
  ImageIcon,
  PlusIcon,
  UploadIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";

import { savePostAction } from "@/app/app/publishing/actions";
import { FormAlert } from "@/components/forms/form-alert";
import { MediaRulesNote } from "@/components/media/media-rules-note";
import { uploadMediaFile } from "@/components/media/upload-file";
import { FormDialog } from "@/components/settings/form-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { MediaType, Network } from "@/generated/prisma/enums";
import { userInputToUtc } from "@/lib/dates";
import { MEDIA_ACCEPT, MEDIA_TYPE_LABELS } from "@/lib/media/content-types";
import { countCharacters } from "@/lib/publishing/schedule";
import {
  MAX_CUSTOM_LABEL_LENGTH,
  MAX_CUSTOM_LABELS,
  MAX_UNIVERSAL_VIDEO_ID,
  type PostIntent,
} from "@/lib/publishing/schemas";
import { cn } from "@/lib/utils";
import { NETWORK_LABELS } from "@/providers/networks";

import { NetworkBadge } from "./network-badge";

export interface ComposerProfile {
  id: string;
  name: string;
  network: Network;
  groupIds: string[];
  needsReconnect: boolean;
  /** The provider's uploadMedia capability. */
  canPostMedia: boolean;
}

export interface ComposerTag {
  id: string;
  text: string;
  anyGroup: boolean;
  groupIds: string[];
}

export interface ComposerMedia {
  id: string;
  filename: string;
  mediaType: MediaType;
  previewUrl: string | null;
}

export interface ComposerInitial {
  postId: string;
  groupId: string;
  profileIds: string[];
  text: string;
  networkTexts: { network: Network; text: string }[];
  media: {
    mediaId: string;
    universalVideoId: string;
    customLabels: string[];
  }[];
  tagIds: string[];
  /** "yyyy-MM-ddTHH:mm" in the workspace time zone. */
  scheduledTimes: string[];
}

interface AttachedMedia {
  mediaId: string;
  universalVideoId: string;
  /** One label per line. */
  labelsText: string;
}

interface Dropped {
  id: string;
  name: string;
  network: Network;
  reason: string;
}

const TYPE_ICONS = {
  PHOTO: ImageIcon,
  VIDEO: FilmIcon,
  DOCUMENT: FileTextIcon,
};

function Thumb({ media }: { media: ComposerMedia | undefined }) {
  if (media?.previewUrl && media.mediaType === "PHOTO") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={media.previewUrl} alt="" className="size-full object-cover" />
    );
  }
  const Icon = TYPE_ICONS[media?.mediaType ?? "DOCUMENT"];
  return <Icon className="size-6 text-muted-foreground" aria-hidden="true" />;
}

function labelsOf(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <div>
        <h2 id={id} className="font-medium">
          {title}
        </h2>
        {description ? (
          <p className="text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function Composer({
  groups,
  profiles,
  tags,
  library,
  timeZone,
  initial,
  minTime,
}: {
  groups: { id: string; name: string }[];
  profiles: ComposerProfile[];
  tags: ComposerTag[];
  library: ComposerMedia[];
  timeZone: string;
  initial: ComposerInitial | null;
  /** Earliest selectable send time, "yyyy-MM-ddTHH:mm" (workspace zone). */
  minTime: string;
}) {
  const router = useRouter();
  const [groupId, setGroupId] = useState(
    initial?.groupId ?? (groups.length === 1 ? groups[0]!.id : ""),
  );
  const [profileIds, setProfileIds] = useState<string[]>(
    initial?.profileIds ?? [],
  );
  const [text, setText] = useState(initial?.text ?? "");
  const [networkTexts, setNetworkTexts] = useState<
    Partial<Record<Network, string>>
  >(() =>
    Object.fromEntries(
      (initial?.networkTexts ?? []).map((t) => [t.network, t.text]),
    ),
  );
  const [overrides, setOverrides] = useState<Network[]>(
    (initial?.networkTexts ?? []).map((t) => t.network),
  );
  const [activeTab, setActiveTab] = useState<Network | "ALL">("ALL");
  const [media, setMedia] = useState<AttachedMedia[]>(
    (initial?.media ?? []).map((m) => ({
      mediaId: m.mediaId,
      universalVideoId: m.universalVideoId,
      labelsText: m.customLabels.join("\n"),
    })),
  );
  const [knownMedia, setKnownMedia] = useState<ComposerMedia[]>(library);
  const [tagIds, setTagIds] = useState<string[]>(initial?.tagIds ?? []);
  const [times, setTimes] = useState<string[]>(initial?.scheduledTimes ?? []);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [dropped, setDropped] = useState<{
    intent: PostIntent;
    profiles: Dropped[];
  } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [uploading, setUploading] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dragIndex = useRef<number | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);

  const mediaById = useMemo(
    () => new Map(knownMedia.map((m) => [m.id, m])),
    [knownMedia],
  );
  const groupProfiles = profiles.filter((p) => p.groupIds.includes(groupId));
  const selected = profiles.filter((p) => profileIds.includes(p.id));
  const selectedNetworks = [...new Set(selected.map((p) => p.network))];
  const hasFacebook = selectedNetworks.includes("FACEBOOK");
  const groupTags = tags.filter(
    (t) => t.anyGroup || t.groupIds.includes(groupId),
  );
  const willDrop =
    media.length > 0 ? selected.filter((p) => !p.canPostMedia) : [];

  function chooseGroup(next: string) {
    setGroupId(next);
    // The same-group rule: profiles and tags from another group go.
    setProfileIds((ids) =>
      ids.filter((id) =>
        profiles.find((p) => p.id === id)?.groupIds.includes(next),
      ),
    );
    setTagIds((ids) =>
      ids.filter((id) => {
        const tag = tags.find((t) => t.id === id);
        return tag && (tag.anyGroup || tag.groupIds.includes(next));
      }),
    );
  }

  function toggle<T>(list: T[], value: T): T[] {
    return list.includes(value)
      ? list.filter((v) => v !== value)
      : [...list, value];
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= media.length || from === to) return;
    setMedia((list) => {
      const next = [...list];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item!);
      return next;
    });
  }

  async function uploadNew(files: File[]) {
    for (const file of files) {
      setUploading(file.name);
      const outcome = await uploadMediaFile(file, () => undefined);
      if (outcome.ok) {
        const asset = outcome.asset;
        setKnownMedia((list) => [
          {
            id: asset.id,
            filename: file.name,
            mediaType: asset.mediaType,
            previewUrl: null,
          },
          ...list,
        ]);
        setMedia((list) => [
          ...list,
          { mediaId: asset.id, universalVideoId: "", labelsText: "" },
        ]);
        toast.success(`${file.name} uploaded.`);
      } else {
        toast.error(`${file.name}: ${outcome.error}`);
      }
    }
    setUploading(null);
  }

  function submit(intent: PostIntent, acknowledgeDroppedProfiles = false) {
    setError(null);
    setFieldErrors({});
    let scheduledTimes: string[] = [];
    if (intent !== "publish_now") {
      try {
        scheduledTimes = times
          .filter((t) => t !== "")
          .map((t) => userInputToUtc(t, timeZone).toISOString());
      } catch {
        setFieldErrors({ scheduledTimes: "Enter a valid time." });
        return;
      }
    }
    const input = {
      postId: initial?.postId,
      groupId,
      profileIds,
      text,
      networkTexts: overrides
        .filter((n) => selectedNetworks.includes(n))
        .map((network) => ({ network, text: networkTexts[network] ?? "" })),
      media: media.map((m) => {
        const asset = mediaById.get(m.mediaId);
        const tracked = hasFacebook && asset?.mediaType === "VIDEO";
        return {
          mediaId: m.mediaId,
          facebook: tracked
            ? {
                universalVideoId: m.universalVideoId,
                customLabels: labelsOf(m.labelsText),
              }
            : null,
        };
      }),
      tagIds,
      intent,
      scheduledTimes,
      acknowledgeDroppedProfiles,
    };
    startTransition(async () => {
      const result = await savePostAction(input);
      if (!result.ok) {
        setError(result.error ?? null);
        setFieldErrors(result.fieldErrors ?? {});
        if (!result.error && result.fieldErrors) {
          setError("Check the highlighted fields.");
        }
        return;
      }
      const data = result.data;
      if (data.status === "needs_confirmation") {
        setDropped({ intent, profiles: data.dropped });
        return;
      }
      setDropped(null);
      const failed = data.published.filter((p) => p.status === "FAILED");
      const retrying = data.published.filter((p) => p.status === "RETRY");
      if (intent === "publish_now") {
        if (retrying.length > 0 && failed.length === 0) {
          toast.warning(
            `${retrying.length} of ${data.published.length} couldn't be sent yet and will be retried automatically.`,
          );
        } else if (failed.length > 0) {
          toast.error(
            `${failed.length} of ${data.published.length} couldn't be published. See the calendar for the reason.`,
          );
        } else {
          toast.success(
            `Published to ${data.published.length} profile${data.published.length === 1 ? "" : "s"}.`,
          );
        }
        router.push("/app/publishing/sent");
      } else {
        toast.success(
          intent === "draft"
            ? "Draft saved."
            : `Scheduled ${data.deliveries} post${data.deliveries === 1 ? "" : "s"}.`,
        );
        router.push("/app/publishing");
      }
    });
  }

  const textFor = (tab: Network | "ALL") =>
    tab === "ALL" ? text : (networkTexts[tab] ?? "");

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => e.preventDefault()}
      aria-label={initial ? "Edit post" : "New post"}
    >
      <Section
        title="Profiles"
        description="Pick a group, then the profiles to post to. All profiles on a post must be in the same group."
      >
        <div className="flex flex-col gap-1">
          <Label htmlFor="composer-group">Group</Label>
          <NativeSelect
            id="composer-group"
            value={groupId}
            onChange={(e) => chooseGroup(e.target.value)}
            aria-invalid={Boolean(fieldErrors.groupId)}
          >
            <NativeSelectOption value="">Choose a group</NativeSelectOption>
            {groups.map((g) => (
              <NativeSelectOption key={g.id} value={g.id}>
                {g.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {groupId === "" ? null : groupProfiles.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            This group has no profiles that can publish.{" "}
            <Link href="/app/settings/groups" className="underline">
              Add profiles to it
            </Link>
            .
          </p>
        ) : (
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Profiles</legend>
            {groupProfiles.map((p) => (
              <label key={p.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={profileIds.includes(p.id)}
                  onChange={() => setProfileIds((ids) => toggle(ids, p.id))}
                />
                <NetworkBadge network={p.network} />
                <span>{p.name}</span>
                {p.needsReconnect ? (
                  <Badge variant="outline">Needs reconnecting</Badge>
                ) : null}
              </label>
            ))}
          </fieldset>
        )}
        {fieldErrors.profileIds ? (
          <p className="text-sm text-destructive" role="alert">
            {fieldErrors.profileIds}
          </p>
        ) : null}
      </Section>

      <Section
        title="Text"
        description="One text for every network, with optional versions for individual networks."
      >
        <div
          role="tablist"
          aria-label="Text per network"
          className="flex flex-wrap gap-1"
        >
          {(
            [
              "ALL",
              ...overrides.filter((n) => selectedNetworks.includes(n)),
            ] as const
          ).map((tab) => (
            <Button
              key={tab}
              type="button"
              role="tab"
              size="sm"
              variant={activeTab === tab ? "secondary" : "ghost"}
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
            >
              {tab === "ALL" ? "All networks" : NETWORK_LABELS[tab]}
            </Button>
          ))}
          {selectedNetworks
            .filter((n) => !overrides.includes(n))
            .map((network) => (
              <Button
                key={`add-${network}`}
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setOverrides((list) => [...list, network]);
                  setNetworkTexts((t) => ({
                    ...t,
                    [network]: t[network] ?? text,
                  }));
                  setActiveTab(network);
                }}
              >
                <PlusIcon aria-hidden="true" />
                {NETWORK_LABELS[network]} version
              </Button>
            ))}
        </div>
        {(() => {
          const tab =
            activeTab !== "ALL" && !selectedNetworks.includes(activeTab)
              ? "ALL"
              : activeTab;
          const value = textFor(tab);
          const label =
            tab === "ALL" ? "Post text" : `${NETWORK_LABELS[tab]} text`;
          return (
            <div className="flex flex-col gap-1" role="tabpanel">
              <Label htmlFor="composer-text">{label}</Label>
              <Textarea
                id="composer-text"
                rows={6}
                value={value}
                aria-invalid={Boolean(fieldErrors.text)}
                onChange={(e) =>
                  tab === "ALL"
                    ? setText(e.target.value)
                    : setNetworkTexts((t) => ({ ...t, [tab]: e.target.value }))
                }
              />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>
                  {tab === "ALL" ? (
                    "Used for every network without its own version."
                  ) : (
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto p-0 text-xs"
                      onClick={() => {
                        setOverrides((list) => list.filter((n) => n !== tab));
                        setActiveTab("ALL");
                      }}
                    >
                      Remove the {NETWORK_LABELS[tab]} version
                    </Button>
                  )}
                </span>
                <span aria-live="polite" data-testid="character-count">
                  {countCharacters(value)} characters
                </span>
              </div>
              {fieldErrors.text ? (
                <p className="text-sm text-destructive" role="alert">
                  {fieldErrors.text}
                </p>
              ) : null}
            </div>
          );
        })()}
      </Section>

      <Section
        title="Media"
        description="Drag to change the order; it's the order on the post."
      >
        <MediaRulesNote />
        {willDrop.length > 0 ? (
          <Alert>
            <AlertTitle>Some profiles can&apos;t post media</AlertTitle>
            <AlertDescription>
              {willDrop
                .map((p) => `${p.name} (${NETWORK_LABELS[p.network]})`)
                .join(", ")}{" "}
              will be left out of this post unless you remove the media.
            </AlertDescription>
          </Alert>
        ) : null}
        {media.length > 0 ? (
          <ol className="flex flex-col gap-2" aria-label="Attached media">
            {media.map((m, index) => {
              const asset = mediaById.get(m.mediaId);
              const showTracking = hasFacebook && asset?.mediaType === "VIDEO";
              const labels = labelsOf(m.labelsText);
              return (
                <li
                  key={m.mediaId}
                  draggable
                  onDragStart={() => {
                    dragIndex.current = index;
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragIndex.current !== null)
                      move(dragIndex.current, index);
                    dragIndex.current = null;
                  }}
                  className="flex flex-col gap-2 rounded-md border p-2"
                  aria-label={`${index + 1}. ${asset?.filename ?? "File"}`}
                >
                  <div className="flex items-center gap-2">
                    <GripVerticalIcon
                      className="size-4 cursor-grab text-muted-foreground"
                      aria-hidden="true"
                    />
                    <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded bg-muted">
                      <Thumb media={asset} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">
                        {asset?.filename ?? "File"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {asset ? MEDIA_TYPE_LABELS[asset.mediaType] : ""}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Move ${asset?.filename ?? "file"} up`}
                      disabled={index === 0}
                      onClick={() => move(index, index - 1)}
                    >
                      <ArrowUpIcon aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Move ${asset?.filename ?? "file"} down`}
                      disabled={index === media.length - 1}
                      onClick={() => move(index, index + 1)}
                    >
                      <ArrowDownIcon aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Remove ${asset?.filename ?? "file"}`}
                      onClick={() =>
                        setMedia((list) =>
                          list.filter((x) => x.mediaId !== m.mediaId),
                        )
                      }
                    >
                      <XIcon aria-hidden="true" />
                    </Button>
                  </div>
                  {showTracking ? (
                    <fieldset className="grid gap-2 rounded bg-muted/50 p-2 sm:grid-cols-2">
                      <legend className="text-xs font-medium">
                        Facebook video tracking (optional)
                      </legend>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor={`uvid-${m.mediaId}`}>
                          Universal video ID
                        </Label>
                        <Input
                          id={`uvid-${m.mediaId}`}
                          maxLength={MAX_UNIVERSAL_VIDEO_ID}
                          value={m.universalVideoId}
                          onChange={(e) =>
                            setMedia((list) =>
                              list.map((x) =>
                                x.mediaId === m.mediaId
                                  ? { ...x, universalVideoId: e.target.value }
                                  : x,
                              ),
                            )
                          }
                        />
                        <span className="text-xs text-muted-foreground">
                          Up to {MAX_UNIVERSAL_VIDEO_ID} characters.
                        </span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor={`labels-${m.mediaId}`}>
                          Custom labels
                        </Label>
                        <Textarea
                          id={`labels-${m.mediaId}`}
                          rows={2}
                          value={m.labelsText}
                          aria-invalid={
                            labels.length > MAX_CUSTOM_LABELS ||
                            labels.some(
                              (l) => l.length > MAX_CUSTOM_LABEL_LENGTH,
                            )
                          }
                          onChange={(e) =>
                            setMedia((list) =>
                              list.map((x) =>
                                x.mediaId === m.mediaId
                                  ? { ...x, labelsText: e.target.value }
                                  : x,
                              ),
                            )
                          }
                        />
                        <span
                          className={cn(
                            "text-xs",
                            labels.length > MAX_CUSTOM_LABELS
                              ? "text-destructive"
                              : "text-muted-foreground",
                          )}
                        >
                          One per line: {labels.length} of {MAX_CUSTOM_LABELS},
                          each up to {MAX_CUSTOM_LABEL_LENGTH} characters. Not
                          shown on the post.
                        </span>
                      </div>
                    </fieldset>
                  ) : null}
                </li>
              );
            })}
          </ol>
        ) : null}
        {fieldErrors.media ? (
          <p className="text-sm text-destructive" role="alert">
            {fieldErrors.media}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setPicked([]);
              setPickerOpen(true);
            }}
          >
            <ImageIcon aria-hidden="true" />
            Add from library
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={uploading !== null}
            onClick={() => uploadRef.current?.click()}
          >
            <UploadIcon aria-hidden="true" />
            {uploading ? `Uploading ${uploading}…` : "Upload new"}
          </Button>
          <input
            ref={uploadRef}
            type="file"
            multiple
            accept={MEDIA_ACCEPT}
            className="sr-only"
            aria-label="Upload media for this post"
            onChange={(e) => {
              void uploadNew(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </div>
        <FormDialog
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          title="Add from library"
          description="Choose files; they're added in the order you pick them."
        >
          {knownMedia.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              The library is empty. Use Upload new.
            </p>
          ) : (
            <ul
              className="grid max-h-96 grid-cols-3 gap-2 overflow-y-auto"
              aria-label="Library files"
            >
              {knownMedia.map((m) => {
                const attached = media.some((x) => x.mediaId === m.id);
                const order = picked.indexOf(m.id);
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      disabled={attached}
                      aria-pressed={order >= 0}
                      aria-label={m.filename}
                      onClick={() => setPicked((list) => toggle(list, m.id))}
                      className={cn(
                        "relative flex w-full flex-col overflow-hidden rounded border text-left disabled:opacity-50",
                        order >= 0 && "ring-2 ring-primary",
                      )}
                    >
                      <span className="flex aspect-square items-center justify-center bg-muted">
                        <Thumb media={m} />
                      </span>
                      <span className="truncate p-1 text-xs">{m.filename}</span>
                      {order >= 0 ? (
                        <span className="absolute top-1 right-1 rounded bg-primary px-1 text-xs text-primary-foreground">
                          {order + 1}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <Button
            type="button"
            disabled={picked.length === 0}
            onClick={() => {
              setMedia((list) => [
                ...list,
                ...picked.map((mediaId) => ({
                  mediaId,
                  universalVideoId: "",
                  labelsText: "",
                })),
              ]);
              setPickerOpen(false);
            }}
          >
            Add {picked.length || ""} file{picked.length === 1 ? "" : "s"}
          </Button>
        </FormDialog>
      </Section>

      <Section title="Tags" description="Active tags available in this group.">
        {groupId === "" ? (
          <p className="text-sm text-muted-foreground">Choose a group first.</p>
        ) : groupTags.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No tags for this group.
          </p>
        ) : (
          <fieldset className="flex flex-wrap gap-3">
            <legend className="sr-only">Tags</legend>
            {groupTags.map((t) => (
              <label key={t.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={tagIds.includes(t.id)}
                  onChange={() => setTagIds((ids) => toggle(ids, t.id))}
                />
                {t.text}
              </label>
            ))}
          </fieldset>
        )}
      </Section>

      <Section
        title="Send times"
        description={`In ${timeZone.replaceAll("_", " ")}. Times must be in the future; seconds are dropped. Each profile gets the post at every time.`}
      >
        <ul className="flex flex-col gap-2" aria-label="Send times">
          {times.map((t, i) => (
            <li key={i} className="flex items-center gap-2">
              <Input
                type="datetime-local"
                aria-label={`Send time ${i + 1}`}
                className="w-auto"
                min={minTime}
                step={60}
                value={t}
                onChange={(e) =>
                  setTimes((list) =>
                    list.map((x, j) => (j === i ? e.target.value : x)),
                  )
                }
              />
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={`Remove send time ${i + 1}`}
                onClick={() =>
                  setTimes((list) => list.filter((_, j) => j !== i))
                }
              >
                <XIcon aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setTimes((list) => [...list, ""])}
          >
            <PlusIcon aria-hidden="true" />
            Add a send time
          </Button>
        </div>
        {fieldErrors.scheduledTimes ? (
          <p className="text-sm text-destructive" role="alert">
            {fieldErrors.scheduledTimes}
          </p>
        ) : null}
        {profileIds.length > 0 && times.filter(Boolean).length > 0 ? (
          <p className="text-sm text-muted-foreground">
            This makes {profileIds.length * times.filter(Boolean).length}{" "}
            scheduled post
            {profileIds.length * times.filter(Boolean).length === 1
              ? ""
              : "s"}{" "}
            ({profileIds.length} profile{profileIds.length === 1 ? "" : "s"} ×{" "}
            {times.filter(Boolean).length} time
            {times.filter(Boolean).length === 1 ? "" : "s"}).
          </p>
        ) : null}
      </Section>

      {dropped ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>
            {dropped.profiles.length === 1
              ? "1 profile can't take this media"
              : `${dropped.profiles.length} profiles can't take this media`}
          </AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {dropped.profiles.map((p) => (
                <li key={p.id}>
                  {p.name} ({NETWORK_LABELS[p.network]}): {p.reason}
                </li>
              ))}
            </ul>
            <p>They will be left out of the post if you continue.</p>
            <div className="mt-2 flex gap-2">
              <Button
                type="button"
                size="sm"
                disabled={pending}
                onClick={() => submit(dropped.intent, true)}
              >
                Continue without them
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setDropped(null)}
              >
                Go back
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      <FormAlert message={error} />

      <div className="flex flex-wrap justify-end gap-2">
        <Link
          href="/app/publishing"
          className={buttonVariants({ variant: "ghost" })}
        >
          Cancel
        </Link>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => submit("draft")}
        >
          Save as draft
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => submit("publish_now")}
        >
          Publish now
        </Button>
        <Button
          type="button"
          disabled={pending}
          onClick={() => submit("schedule")}
        >
          {pending ? "Saving…" : "Schedule"}
        </Button>
      </div>
    </form>
  );
}
