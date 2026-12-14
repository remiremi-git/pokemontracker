// components/CampaignPickerModal.tsx
import React, { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConsoleDialog, DialogHeading, ConfirmAction } from "@/components/modals/ConsoleDialog";

type CampaignMeta = {
  id: string;
  name: string;
  updatedAt: number;
};

type SavedEncounter = {
  round?: number;
  activeIndex?: number;
  combatants?: { name?: string }[];
  noncombatants?: unknown[];
};

type Props = {
  isOpen: boolean;
  onClose: () => void;

  campaigns: CampaignMeta[];
  activeId: string | null;

  onCreate: (name: string) => Promise<void>;
  readSavedState: (id: string) => SavedEncounter | null;
  onPrepare: (id: string) => Promise<boolean>;
  onLoad: (id: string) => Promise<boolean>;
  onRename: (id: string, name: string) => Promise<boolean>;
  onDelete: (id: string) => Promise<void>;
  onDuplicate: (id: string) => Promise<void>;

  onExport: (id: string) => Promise<string | undefined>;
  onImport: (json: string) => Promise<void>;

  error?: string | null;
};

function formatDate(ts: number) {
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return "";
  }
}

export default function CampaignPickerModal({
  isOpen,
  onClose,
  campaigns,
  activeId,
  onCreate,
  onLoad,
  onPrepare,
  readSavedState,
  onRename,
  onDelete,
  onDuplicate,
  onExport,
  onImport,
  error,
}: Props) {
  const [pendingDelete, setPendingDelete] = useState<CampaignMeta | null>(null);
  const [newName, setNewName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const sorted = useMemo(() => {
    return [...campaigns].sort((a, b) => b.updatedAt - a.updatedAt);
  }, [campaigns]);

  const saved = useMemo(() => isOpen ? new Map(campaigns.map(c => [c.id, readSavedState(c.id)])) : new Map<string, SavedEncounter | null>(),
    [campaigns, isOpen, readSavedState]);

  if (!isOpen) return null;


  return (
    <ConsoleDialog title="Campaigns" kind="campaign" size="medium" onClose={onClose}>
      <div className="flex items-center justify-between">
          <DialogHeading>Campaigns</DialogHeading>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>

        {error ? (
          <div className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        <div className="mt-4 flex gap-2">
          <input
            className="w-full rounded-lg border px-3 py-2"
            placeholder="New campaign name…"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <Button
            onClick={async () => {
              const name = newName.trim() || "Untitled Campaign";
              setBusyId("create");
              try {
                await onCreate(name);
                setNewName("");
              } finally {
                setBusyId(null);
              }
            }}
            disabled={busyId === "create"}
          >
            Create
          </Button>

          <label className="inline-flex items-center gap-2">
            <input
              type="file"
              accept="application/json"
              className="sr-only" aria-label="Import campaign"
              onChange={async (e) => {
                const input = e.currentTarget;
                const file = input.files?.[0];
                if (!file) return;
                setBusyId("import");
                try {
                  await onImport(await file.text());
                } finally {
                  setBusyId(null);
                  input.value = "";
                }
              }}
            />
            <span className="cursor-pointer rounded-lg border px-3 py-2 text-sm">
              Import…
            </span>
          </label>
        </div>

        <div className="mt-4 max-h-[55vh] overflow-auto rounded-xl border">
          {sorted.length === 0 ? (
            <div className="p-4 text-sm text-slate-300">
              No campaigns yet. Create one to begin.
            </div>
          ) : (
            <ul className="divide-y">
              {sorted.map((c) => {
                const encounter = saved.get(c.id);
                const round = encounter?.round ?? 0;
                const combatants = encounter?.combatants ?? [];
                const activeName = combatants[encounter?.activeIndex ?? -1]?.name;
                const isActive = c.id === activeId;
                const isRenaming = renamingId === c.id;

                return (
                  <li key={c.id} className="p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-36 flex-1">
                        {isRenaming ? (
                          <div className="flex gap-2">
                            <input
                              className="w-full rounded-lg border px-3 py-2"
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                            />
                            <Button
                              onClick={async () => {
                                setBusyId(c.id);
                                try {
                                  if (await onRename(c.id, renameValue.trim() || c.name)) {
                                    setRenamingId(null);
                                  }
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              disabled={busyId === c.id}
                            >
                              Save
                            </Button>
                            <Button
                              variant="ghost"
                              onClick={() => setRenamingId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-2">
                              <div className="truncate text-base font-semibold">
                                {c.name}
                              </div>
                              {isActive ? (
                                <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs text-white">
                                  Active
                                </span>
                              ) : null}
                            </div>
                            <p className="campaign-progress">
                              {encounter ? (round > 0 ? "Round " + round + " · " + (activeName ?? "Awaiting next turn") : "Ready to prepare") : "Saved encounter unavailable"}
                            </p>
                            {encounter && <p className="text-xs text-slate-300">{combatants.length} in initiative · {encounter.noncombatants?.length ?? 0} in reserves</p>}
                            <div className="mt-1 text-xs text-slate-300">
                              Updated: {formatDate(c.updatedAt)}
                            </div>
                          </>
                        )}
                      </div>

                      {!isRenaming ? (
                        <div className="campaign-actions flex flex-wrap justify-end gap-2">
                          <Button
                            onClick={async () => {
                              setBusyId(c.id);
                              try {
                                if (await onLoad(c.id)) onClose();
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            disabled={busyId === c.id}
                          >
                            {round > 0 ? "Resume" : "Load"}
                          </Button>
                          <Button variant="outline" disabled={busyId === c.id || !encounter} onClick={async () => {
                            setBusyId(c.id);
                            try { if (await onPrepare(c.id)) onClose(); }
                            finally { setBusyId(null); }
                          }}>Prepare roster</Button>

                          <Button
                            variant="outline"
                            onClick={() => {
                              setRenamingId(c.id);
                              setRenameValue(c.name);
                            }}
                          >
                            Rename
                          </Button>

                          <Button
                            variant="outline"
                            onClick={async () => {
                              setBusyId(c.id);
                              try {
                                await onDuplicate(c.id);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            disabled={busyId === c.id}
                          >
                            Duplicate
                          </Button>

                          <Button
                            variant="outline"
                            onClick={async () => {
                              const json = await onExport(c.id);
                              if (json === undefined) return;
                              const blob = new Blob([json], { type: "application/json" });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement("a");
                              a.href = url;
                              a.download = `${c.name.replaceAll(/[^\w\-]+/g, "_")}.json`;
                              document.body.appendChild(a);
                              a.click();
                              a.remove();
                              URL.revokeObjectURL(url);
                            }}
                          >
                            Export
                          </Button>

                          <Button
                            variant="destructive"
                            onClick={() => setPendingDelete(c)}
                            disabled={busyId === c.id}
                          >
                            Delete
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="mt-3 text-xs text-slate-300">
          Tip: Autosave happens automatically for the active campaign.
        </div>
      {pendingDelete && <ConfirmAction title={"Delete " + pendingDelete.name + "?"} message="This permanently removes the saved campaign from this browser." action="Delete campaign"
        onCancel={() => setPendingDelete(null)} onConfirm={async () => {
          const id = pendingDelete.id;
          setPendingDelete(null); setBusyId(id);
          try { await onDelete(id); } finally { setBusyId(null); }
        }}/>}
    </ConsoleDialog>
  );
}
