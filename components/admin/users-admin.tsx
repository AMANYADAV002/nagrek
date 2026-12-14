"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { GlassCard } from "@/components/glass/glass-card";
import { GradientButton } from "@/components/glass/gradient-button";
import { PageHeader } from "@/components/glass/section-heading";
import { EmptyState } from "@/components/glass/states";
import {
  deleteUserFile,
  listAdminUsers,
  listUserFiles,
  updateAdminUser,
  updateUserFile,
  type AdminFile,
  type AdminUserRow,
} from "@/lib/actions/admin";
import { backendEnabled } from "@/lib/supabase/env";

/** Live operator view of member profiles and story files. */
export function UsersAdmin() {
  const live = backendEnabled();
  const [people, setPeople] = useState<AdminUserRow[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<AdminUserRow | null>(null);
  const [files, setFiles] = useState<AdminFile[] | null>(null);
  const [busy, setBusy] = useState(false);

  const loadPeople = useCallback(async () => {
    const rows = await listAdminUsers();
    setPeople(rows);
  }, []);

  useEffect(() => {
    if (!live) return;
    let ignore = false;
    listAdminUsers().then((rows) => {
      if (!ignore) setPeople(rows);
    });
    return () => {
      ignore = true;
    };
  }, [live]);

  const choose = async (row: AdminUserRow) => {
    setSelected(row.id);
    setDraft(row);
    setFiles(null);
    setFiles(await listUserFiles(row.id));
  };

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    const res = await updateAdminUser(draft);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Profile saved");
    await loadPeople();
  };

  if (!live) {
    return (
      <PageHeader
        eyebrow="People"
        title="Member records"
        description="Sign in against the live database to open member profiles and story files."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="People"
        title="Member records"
        description="Profiles and story files for signed-in operators. Date of birth is not shown."
      />
      {people === null ? (
        <p className="text-sm text-soft">Loading people…</p>
      ) : people.length === 0 ? (
        <EmptyState title="No profiles yet" description="Accounts appear here after they are created." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <ul className="space-y-2">
            {people.map((person) => (
              <li key={person.id}>
                <button
                  type="button"
                  onClick={() => void choose(person)}
                  className="w-full rounded-2xl px-3 py-2 text-left hover:bg-white/10"
                >
                  <span className="block text-sm">{person.name}</span>
                  <span className="block text-xs text-soft">@{person.handle}{person.suspended ? " · suspended" : ""}</span>
                </button>
              </li>
            ))}
          </ul>
          {draft && selected === draft.id ? (
            <GlassCard className="space-y-4 p-4">
              <label className="block text-sm">
                Name
                <input className="mt-1 w-full rounded-xl bg-white/5 px-3 py-2" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
              </label>
              <label className="block text-sm">
                Handle
                <input className="mt-1 w-full rounded-xl bg-white/5 px-3 py-2" value={draft.handle} onChange={(event) => setDraft({ ...draft, handle: event.target.value })} />
              </label>
              <label className="block text-sm">
                Bio
                <textarea className="mt-1 w-full rounded-xl bg-white/5 px-3 py-2" rows={3} value={draft.bio} onChange={(event) => setDraft({ ...draft, bio: event.target.value })} />
              </label>
              <p className="text-xs text-soft">{draft.email || "No email on the auth record"}{draft.city ? ` · ${draft.city}` : ""}</p>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={draft.suspended} onChange={(event) => setDraft({ ...draft, suspended: event.target.checked })} />
                Suspend this account
              </label>
              <GradientButton type="button" disabled={busy} onClick={() => void save()}>
                {busy ? "Saving…" : "Save profile"}
              </GradientButton>
              <div className="space-y-3">
                <h2 className="text-sm">Story files</h2>
                {files === null ? <p className="text-xs text-soft">Loading files…</p> : null}
                {files?.length === 0 ? <p className="text-xs text-soft">No story files.</p> : null}
                {files?.map((file) => (
                  <FileRow key={file.id} file={file} onChange={async () => setFiles(await listUserFiles(draft.id))} />
                ))}
              </div>
            </GlassCard>
          ) : (
            <p className="text-sm text-soft">Choose a person to edit their profile and files.</p>
          )}
        </div>
      )}
    </div>
  );
}

function FileRow({ file, onChange }: { file: AdminFile; onChange: () => Promise<void> }) {
  const [caption, setCaption] = useState(file.caption ?? "");
  const [hidden, setHidden] = useState(file.hidden);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const res = await updateUserFile({ storyId: file.id, caption, hidden });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("File updated");
    await onChange();
  };

  const remove = async () => {
    setBusy(true);
    const res = await deleteUserFile(file.id);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("File deleted");
    await onChange();
  };

  return (
    <div className="rounded-2xl bg-white/5 p-3">
      {file.src && file.kind === "image" ? <img src={file.src} alt="" className="mb-2 h-28 w-full rounded-xl object-cover" /> : null}
      {file.src && file.kind === "video" ? <video src={file.src} className="mb-2 h-28 w-full rounded-xl object-cover" controls playsInline /> : null}
      <input className="w-full rounded-xl bg-black/20 px-3 py-2 text-sm" value={caption} onChange={(event) => setCaption(event.target.value)} />
      <label className="mt-2 flex items-center gap-2 text-xs">
        <input type="checkbox" checked={hidden} onChange={(event) => setHidden(event.target.checked)} />
        Hidden
      </label>
      <div className="mt-2 flex gap-2">
        <button type="button" className="text-xs underline" disabled={busy} onClick={() => void save()}>Save file</button>
        <button type="button" className="text-xs text-red-300 underline" disabled={busy} onClick={() => void remove()}>Delete</button>
      </div>
    </div>
  );
}
