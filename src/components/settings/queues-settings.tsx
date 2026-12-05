"use client";

import {
  createQueue,
  deleteQueue,
  updateQueue,
} from "@/app/app/settings/actions";

import type { CheckboxOption } from "./checkbox-group";
import {
  type LinkedSetConfig,
  type LinkedSetRow,
  LinkedSetSettings,
  type LinkedSetValues,
} from "./linked-set-settings";

const CONFIG: LinkedSetConfig = {
  noun: "queue",
  heading: "Queues",
  intro:
    "Where incoming cases wait to be picked up, and which teams work them.",
  linksLegend: "Teams",
  linksColumn: "Teams",
  linksEmpty: "No teams yet. Create teams first, then link them here.",
  linksField: "teamIds",
  deleteDescription:
    "A queue that still has cases can't be deleted; move its cases first.",
  flag: {
    label: "Assign new cases round-robin",
    description:
      "Each new case in this queue goes to the next member of its teams, in turn. Viewers are skipped.",
    column: "Round-robin",
  },
};

const toInput = (v: LinkedSetValues) => ({
  name: v.name,
  description: v.description,
  teamIds: v.links,
  autoAssign: v.flag,
});

export function QueuesSettings({
  queues,
  teams,
}: {
  queues: LinkedSetRow[];
  teams: CheckboxOption[];
}) {
  return (
    <LinkedSetSettings
      config={CONFIG}
      rows={queues}
      options={teams}
      create={(v) => createQueue(toInput(v))}
      update={(id, v) => updateQueue({ id, ...toInput(v) })}
      remove={(id) => deleteQueue({ id })}
    />
  );
}
