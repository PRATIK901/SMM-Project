"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  type Control,
  Controller,
  type FieldErrors,
  type Path,
  useFieldArray,
  useForm,
  type UseFormRegister,
} from "react-hook-form";
import { toast } from "sonner";

import {
  createTopicAction,
  updateTopicAction,
} from "@/app/app/listening/actions";
import { applyServerFieldErrors } from "@/components/forms/apply-server-errors";
import { FormAlert } from "@/components/forms/form-alert";
import { TextField } from "@/components/forms/text-field";
import { CheckboxGroup } from "@/components/settings/checkbox-group";
import { SelectField } from "@/components/settings/select-field";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import {
  LISTENING_NETWORK_LABELS,
  LISTENING_NETWORKS,
  TOPIC_TYPE_EXAMPLES,
} from "@/lib/listening/fields";
import { splitTerms, topicSchema } from "@/lib/listening/topic";

export interface TopicFormValues {
  name: string;
  topicType: string;
  description: string;
  groupId: string;
  keywords: string;
  keywordMode: "ANY" | "ALL";
  excludeTerms: string;
  networks: string[];
  themeGroups: {
    id?: string;
    name: string;
    themes: { id?: string; name: string; keywords: string }[];
  }[];
}

function toInput(values: TopicFormValues) {
  return {
    name: values.name,
    topicType: values.topicType.trim().toUpperCase().replace(/\s+/g, "_"),
    description: values.description,
    groupId: values.groupId,
    keywords: splitTerms(values.keywords),
    keywordMode: values.keywordMode,
    excludeTerms: splitTerms(values.excludeTerms),
    networks: values.networks,
    themeGroups: values.themeGroups.map((g) => ({
      ...(g.id ? { id: g.id } : {}),
      name: g.name,
      themes: g.themes.map((t) => ({
        ...(t.id ? { id: t.id } : {}),
        name: t.name,
        keywords: splitTerms(t.keywords),
      })),
    })),
  };
}

/** Reads an RHF error message at a dotted path. */
function errorAt(
  errors: FieldErrors<TopicFormValues>,
  path: string,
): string | undefined {
  let node: unknown = errors;
  for (const part of path.split(".")) {
    if (!node || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  const message = (node as { message?: unknown } | undefined)?.message;
  return typeof message === "string" ? message : undefined;
}

function TermsField({
  id,
  label,
  description,
  error,
  ...props
}: React.ComponentProps<typeof Textarea> & {
  id: string;
  label: string;
  description: string;
  error?: string;
}) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea
        id={id}
        rows={2}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-description${error ? ` ${id}-error` : ""}`}
        {...props}
      />
      <FieldDescription id={`${id}-description`}>
        {description}
      </FieldDescription>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </Field>
  );
}

function ThemesEditor({
  groupIndex,
  uid,
  control,
  register,
  errors,
}: {
  groupIndex: number;
  uid: string;
  control: Control<TopicFormValues>;
  register: UseFormRegister<TopicFormValues>;
  errors: FieldErrors<TopicFormValues>;
}) {
  const themes = useFieldArray({
    control,
    name: `themeGroups.${groupIndex}.themes`,
  });
  const listError = errorAt(errors, `themeGroups.${groupIndex}.themes`);
  return (
    <div className="flex flex-col gap-3">
      {themes.fields.map((theme, i) => {
        const base = `themeGroups.${groupIndex}.themes.${i}` as const;
        return (
          <div
            key={theme.id}
            className="grid gap-3 rounded-md border p-3 sm:grid-cols-[1fr_2fr_auto] sm:items-start"
          >
            <TextField
              id={`${uid}-theme-${groupIndex}-${i}-name`}
              label="Theme"
              error={errorAt(errors, `${base}.name`)}
              {...register(`${base}.name`)}
            />
            <TextField
              id={`${uid}-theme-${groupIndex}-${i}-keywords`}
              label="Theme keywords"
              description="Comma-separated. A message is in the theme when it contains any of them."
              error={errorAt(errors, `${base}.keywords`)}
              {...register(`${base}.keywords`)}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="sm:mt-6"
              aria-label={`Remove theme ${i + 1}`}
              onClick={() => themes.remove(i)}
            >
              <Trash2Icon aria-hidden />
            </Button>
          </div>
        );
      })}
      {listError ? (
        <p className="text-sm text-destructive">{listError}</p>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => themes.append({ name: "", keywords: "" })}
      >
        <PlusIcon aria-hidden /> Add theme
      </Button>
    </div>
  );
}

/** The topic builder: create a topic, or edit one (`topicId`). */
export function TopicForm({
  topicId,
  defaultValues,
  groups,
}: {
  topicId?: string;
  defaultValues: TopicFormValues;
  groups: { value: string; label: string }[];
}) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    control,
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<TopicFormValues>({ defaultValues });
  // Unique per form: the new-topic and edit forms can both stay mounted
  // (hidden) after navigating, so they must not share element ids.
  const uid = `topic-${topicId ?? "new"}`;
  const groupsArray = useFieldArray({ control, name: "themeGroups" });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    clearErrors();
    const input = toInput(values);
    // The same schema the Server Action uses.
    const parsed = topicSchema.safeParse(input);
    if (!parsed.success) {
      let first = true;
      for (const issue of parsed.error.issues) {
        setError(
          issue.path.join(".") as Path<TopicFormValues>,
          { type: "validate", message: issue.message },
          { shouldFocus: first },
        );
        first = false;
      }
      return;
    }
    const result = topicId
      ? await updateTopicAction({ ...parsed.data, id: topicId })
      : await createTopicAction(parsed.data);
    if (!result.ok) {
      setFormError(result.error ?? null);
      applyServerFieldErrors(setError, result.fieldErrors);
      return;
    }
    if (topicId) {
      const data = result.data as { recollected: boolean };
      toast.success(
        data.recollected
          ? "Topic saved. Its query changed, so its messages were collected again."
          : "Topic saved.",
      );
      router.push(`/app/listening/${topicId}`);
    } else {
      const data = result.data as { id: string; collected: number | null };
      toast.success(
        data.collected === null
          ? "Topic created. Its messages will be collected shortly."
          : `Topic created with ${data.collected} message${data.collected === 1 ? "" : "s"}.`,
      );
      router.push(`/app/listening/${data.id}`);
    }
  });

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-label={topicId ? "Edit topic" : "New topic"}
      className="flex max-w-3xl flex-col gap-8"
    >
      <FormAlert message={formError} />

      <section aria-labelledby={`${uid}-about`} className="flex flex-col gap-4">
        <h2 id={`${uid}-about`} className="text-lg font-semibold">
          About the topic
        </h2>
        <TextField
          id={`${uid}-name`}
          label="Name"
          error={errors.name?.message}
          {...register("name")}
        />
        <TextField
          id={`${uid}-type`}
          label="Topic type"
          list={`${uid}-type-options`}
          description="A category in capitals, such as BRAND_HEALTH or INDUSTRY_INSIGHTS."
          error={errors.topicType?.message}
          {...register("topicType")}
        />
        <datalist id={`${uid}-type-options`}>
          {TOPIC_TYPE_EXAMPLES.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        <Field data-invalid={errors.description ? true : undefined}>
          <FieldLabel htmlFor={`${uid}-description`}>
            Description (optional)
          </FieldLabel>
          <Textarea
            id={`${uid}-description`}
            rows={2}
            aria-invalid={errors.description ? true : undefined}
            {...register("description")}
          />
          <FieldError>{errors.description?.message}</FieldError>
        </Field>
        <SelectField
          id={`${uid}-group`}
          label="Group"
          options={groups}
          error={errors.groupId?.message}
          {...register("groupId")}
        />
      </section>

      <section aria-labelledby={`${uid}-query`} className="flex flex-col gap-4">
        <h2 id={`${uid}-query`} className="text-lg font-semibold">
          What to listen for
        </h2>
        <TermsField
          id={`${uid}-keywords`}
          label="Keywords to include"
          description="Comma-separated or one per line. Whole words or phrases; case doesn't matter."
          error={errors.keywords?.message}
          {...register("keywords")}
        />
        <Controller
          control={control}
          name="keywordMode"
          render={({ field }) => (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">
                A message must contain
              </legend>
              {(
                [
                  ["ANY", "Any of the keywords"],
                  ["ALL", "All of the keywords"],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name={field.name}
                    value={value}
                    checked={field.value === value}
                    onChange={() => field.onChange(value)}
                    className="size-4 accent-primary"
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          )}
        />
        <TermsField
          id={`${uid}-exclude`}
          label="Words to exclude"
          description="Public messages with any of these are left out."
          error={errors.excludeTerms?.message}
          {...register("excludeTerms")}
        />
        <Controller
          control={control}
          name="networks"
          render={({ field }) => (
            <CheckboxGroup
              id={`${uid}-networks`}
              legend="Networks"
              options={LISTENING_NETWORKS.map((n) => ({
                value: n,
                label: LISTENING_NETWORK_LABELS[n],
              }))}
              value={field.value}
              onChange={field.onChange}
              error={errors.networks?.message}
              emptyText=""
            />
          )}
        />
        <p className="text-sm text-muted-foreground">
          Posts from your connected profiles on these networks are included too,
          whatever their words.
        </p>
      </section>

      <section
        aria-labelledby={`${uid}-themes`}
        className="flex flex-col gap-4"
      >
        <div>
          <h2 id={`${uid}-themes`} className="text-lg font-semibold">
            Themes
          </h2>
          <p className="text-sm text-muted-foreground">
            Group themes to sort the conversation. Each theme collects the
            messages that contain its keywords.
          </p>
        </div>
        {groupsArray.fields.map((group, g) => (
          <fieldset
            key={group.id}
            className="flex flex-col gap-3 rounded-lg border p-4"
          >
            <legend className="px-1 text-sm font-medium">
              Theme group {g + 1}
            </legend>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <TextField
                  id={`${uid}-theme-group-${g}-name`}
                  label="Group name"
                  error={errorAt(errors, `themeGroups.${g}.name`)}
                  {...register(`themeGroups.${g}.name`)}
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                onClick={() => groupsArray.remove(g)}
              >
                Remove group
              </Button>
            </div>
            <ThemesEditor
              uid={uid}
              groupIndex={g}
              control={control}
              register={register}
              errors={errors}
            />
          </fieldset>
        ))}
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() =>
            groupsArray.append({
              name: "",
              themes: [{ name: "", keywords: "" }],
            })
          }
        >
          <PlusIcon aria-hidden /> Add theme group
        </Button>
      </section>

      <div className="flex gap-2">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting
            ? topicId
              ? "Saving…"
              : "Creating and collecting…"
            : topicId
              ? "Save topic"
              : "Create topic"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() =>
            router.push(
              topicId ? `/app/listening/${topicId}` : "/app/listening",
            )
          }
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
