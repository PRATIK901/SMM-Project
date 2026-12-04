"use client";

import { createTeam, deleteTeam, updateTeam } from "@/app/app/settings/actions";

import type { CheckboxOption } from "./checkbox-group";
import {
  type LinkedSetConfig,
  type LinkedSetRow,
  LinkedSetSettings,
  type LinkedSetValues,
} from "./linked-set-settings";

const CONFIG: LinkedSetConfig = {
  noun: "team",
  heading: "Teams",
  intro:
    "Groups of people who work cases together. Queues are linked to teams.",
  linksLegend: "Members",
  linksColumn: "Members",
  linksEmpty: "No members in this workspace yet.",
  linksField: "memberIds",
  deleteDescription:
    "The team is removed from its queues. Its members stay in the workspace.",
};

const toInput = (v: LinkedSetValues) => ({
  name: v.name,
  description: v.description,
  memberIds: v.links,
});

export function TeamsSettings({
  teams,
  members,
}: {
  teams: LinkedSetRow[];
  members: CheckboxOption[];
}) {
  return (
    <LinkedSetSettings
      config={CONFIG}
      rows={teams}
      options={members}
      create={(v) => createTeam(toInput(v))}
      update={(id, v) => updateTeam({ id, ...toInput(v) })}
      remove={(id) => deleteTeam({ id })}
    />
  );
}
