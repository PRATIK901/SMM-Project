"use server";

import { redirect } from "next/navigation";

import { APP_HOME_PATH } from "@/lib/auth/redirects";
import {
  changeRoleSchema,
  demoProfileSchema,
  groupProfilesSchema,
  groupSchema,
  idSchema,
  inviteSchema,
  memberSchema,
  queueSchema,
  renameGroupSchema,
  tagActiveSchema,
  tagSchema,
  teamSchema,
  updateQueueSchema,
  updateTagSchema,
  updateTeamSchema,
  workspaceGeneralSchema,
} from "@/lib/settings/schemas";
import { workspaceAction } from "@/server/actions";
import { clearWorkspaceCookie } from "@/server/auth/workspace-cookie";
import { getRequestOrigin } from "@/server/http";
import { actorFrom } from "@/server/services/actor";
import { retryJob } from "@/server/services/jobs/system";
import { updateGeneralSettings } from "@/server/services/settings/general";
import {
  createWorkspaceGroup,
  deleteWorkspaceGroup,
  renameWorkspaceGroup,
  setWorkspaceGroupProfiles,
} from "@/server/services/settings/groups";
import {
  inviteMember,
  renewMemberInvitation,
  revokeMemberInvitation,
} from "@/server/services/settings/invitations";
import {
  addDemoProfile,
  disconnectSocialProfile,
  removeSocialProfile,
  syncSocialProfile,
} from "@/server/services/profiles/connection";
import {
  changeMemberRole,
  removeMember,
} from "@/server/services/settings/members";
import {
  createWorkspaceQueue,
  deleteWorkspaceQueue,
  updateWorkspaceQueue,
} from "@/server/services/settings/queues";
import {
  createWorkspaceTag,
  deleteWorkspaceTag,
  setWorkspaceTagActive,
  updateWorkspaceTag,
} from "@/server/services/settings/tags";
import {
  createWorkspaceTeam,
  deleteWorkspaceTeam,
  updateWorkspaceTeam,
} from "@/server/services/settings/teams";

/*
 * Settings Server Actions. Every one runs through workspaceAction, which
 * checks the permission on the server (src/lib/auth/permissions.ts) for the
 * current workspace before doing anything. Services write the audit log.
 */

// General ------------------------------------------------------------------

export async function saveGeneralSettings(input: unknown) {
  return workspaceAction(
    "settings.manage",
    workspaceGeneralSchema,
    input,
    async (ctx, data) => {
      await updateGeneralSettings(actorFrom(ctx), data);
    },
  );
}

// Users --------------------------------------------------------------------

export async function inviteUser(input: unknown) {
  return workspaceAction(
    "members.manage",
    inviteSchema,
    input,
    async (ctx, data) => {
      const issued = await inviteMember(actorFrom(ctx), data, {
        origin: await getRequestOrigin(),
        workspaceName: ctx.workspace.name,
      });
      return {
        email: issued.email,
        url: issued.url,
        emailSent: issued.emailSent,
      };
    },
  );
}

export async function renewInvitation(input: unknown) {
  return workspaceAction(
    "members.manage",
    idSchema,
    input,
    async (ctx, data) => {
      const issued = await renewMemberInvitation(actorFrom(ctx), data, {
        origin: await getRequestOrigin(),
        workspaceName: ctx.workspace.name,
      });
      return {
        email: issued.email,
        url: issued.url,
        emailSent: issued.emailSent,
      };
    },
  );
}

export async function revokeInvitation(input: unknown) {
  return workspaceAction(
    "members.manage",
    idSchema,
    input,
    async (ctx, data) => {
      await revokeMemberInvitation(actorFrom(ctx), data);
    },
  );
}

export async function changeRole(input: unknown) {
  return workspaceAction(
    "members.manage",
    changeRoleSchema,
    input,
    async (ctx, data) => {
      await changeMemberRole(actorFrom(ctx), data);
    },
  );
}

export async function removeUser(input: unknown) {
  const result = await workspaceAction(
    "members.manage",
    memberSchema,
    input,
    async (ctx, data) => removeMember(actorFrom(ctx), data),
  );
  // Someone who removed themselves has no access here any more.
  if (result.ok && result.data.self) {
    await clearWorkspaceCookie();
    redirect(APP_HOME_PATH);
  }
  return result;
}

// Groups -------------------------------------------------------------------

export async function createGroup(input: unknown) {
  return workspaceAction(
    "settings.manage",
    groupSchema,
    input,
    async (ctx, data) => {
      await createWorkspaceGroup(actorFrom(ctx), data);
    },
  );
}

export async function renameGroup(input: unknown) {
  return workspaceAction(
    "settings.manage",
    renameGroupSchema,
    input,
    async (ctx, data) => {
      await renameWorkspaceGroup(actorFrom(ctx), data);
    },
  );
}

export async function deleteGroup(input: unknown) {
  return workspaceAction(
    "settings.manage",
    idSchema,
    input,
    async (ctx, data) => {
      await deleteWorkspaceGroup(actorFrom(ctx), data);
    },
  );
}

export async function setGroupProfiles(input: unknown) {
  return workspaceAction(
    "settings.manage",
    groupProfilesSchema,
    input,
    async (ctx, data) => {
      await setWorkspaceGroupProfiles(actorFrom(ctx), data);
    },
  );
}

// Tags ---------------------------------------------------------------------

export async function createTag(input: unknown) {
  return workspaceAction(
    "settings.manage",
    tagSchema,
    input,
    async (ctx, data) => {
      await createWorkspaceTag(actorFrom(ctx), data);
    },
  );
}

export async function updateTag(input: unknown) {
  return workspaceAction(
    "settings.manage",
    updateTagSchema,
    input,
    async (ctx, data) => {
      await updateWorkspaceTag(actorFrom(ctx), data);
    },
  );
}

export async function setTagActive(input: unknown) {
  return workspaceAction(
    "settings.manage",
    tagActiveSchema,
    input,
    async (ctx, data) => {
      await setWorkspaceTagActive(actorFrom(ctx), data);
    },
  );
}

export async function deleteTag(input: unknown) {
  return workspaceAction(
    "settings.manage",
    idSchema,
    input,
    async (ctx, data) => {
      await deleteWorkspaceTag(actorFrom(ctx), data);
    },
  );
}

// Teams --------------------------------------------------------------------

export async function createTeam(input: unknown) {
  return workspaceAction(
    "settings.manage",
    teamSchema,
    input,
    async (ctx, data) => {
      await createWorkspaceTeam(actorFrom(ctx), data);
    },
  );
}

export async function updateTeam(input: unknown) {
  return workspaceAction(
    "settings.manage",
    updateTeamSchema,
    input,
    async (ctx, data) => {
      await updateWorkspaceTeam(actorFrom(ctx), data);
    },
  );
}

export async function deleteTeam(input: unknown) {
  return workspaceAction(
    "settings.manage",
    idSchema,
    input,
    async (ctx, data) => {
      await deleteWorkspaceTeam(actorFrom(ctx), data);
    },
  );
}

// Queues -------------------------------------------------------------------

export async function createQueue(input: unknown) {
  return workspaceAction(
    "settings.manage",
    queueSchema,
    input,
    async (ctx, data) => {
      await createWorkspaceQueue(actorFrom(ctx), data);
    },
  );
}

export async function updateQueue(input: unknown) {
  return workspaceAction(
    "settings.manage",
    updateQueueSchema,
    input,
    async (ctx, data) => {
      await updateWorkspaceQueue(actorFrom(ctx), data);
    },
  );
}

export async function deleteQueue(input: unknown) {
  return workspaceAction(
    "settings.manage",
    idSchema,
    input,
    async (ctx, data) => {
      await deleteWorkspaceQueue(actorFrom(ctx), data);
    },
  );
}

// Profiles -----------------------------------------------------------------

export async function addDemoSocialProfile(input: unknown) {
  return workspaceAction(
    "settings.manage",
    demoProfileSchema,
    input,
    async (ctx, data) => {
      const profile = await addDemoProfile(actorFrom(ctx), data);
      return { name: profile.name };
    },
  );
}

export async function disconnectProfile(input: unknown) {
  return workspaceAction(
    "settings.manage",
    idSchema,
    input,
    async (ctx, data) => {
      await disconnectSocialProfile(actorFrom(ctx), data);
    },
  );
}

export async function removeProfile(input: unknown) {
  return workspaceAction(
    "settings.manage",
    idSchema,
    input,
    async (ctx, data) => {
      await removeSocialProfile(actorFrom(ctx), data);
    },
  );
}

export async function syncProfile(input: unknown) {
  return workspaceAction(
    "settings.manage",
    idSchema,
    input,
    async (ctx, data) => syncSocialProfile(actorFrom(ctx), data),
  );
}

// System ---------------------------------------------------------------------

/** Settings > System: runs a failed background job again (owners only). */
export async function retryJobAction(input: unknown) {
  return workspaceAction(
    "system.manage",
    idSchema,
    input,
    async (ctx, data) => {
      await retryJob(actorFrom(ctx), { jobId: data.id });
    },
  );
}
