import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAllMoves } from "@/lib/useAllMoves";
import { useAllAbilities } from "@/lib/useAllAbilities";
import type { CatalogSource } from "@/lib/catalogReader";
import { ConsoleDialog, DialogHeading } from "@/components/modals/ConsoleDialog";



function catalogStatus(catalog: {
  loading: boolean;
  error: boolean;
  source: CatalogSource | null;
  updatedAt: number | null;
  items: unknown[];
}) {
  if (catalog.loading) return "Checking…";
  if (!catalog.source) return "Unavailable. Try again.";
  const source = { notion: "Live from Notion", cached: "Last successful Notion load", bundled: "Bundled snapshot" };
  const age = catalog.updatedAt ? new Date(catalog.updatedAt).toLocaleString() : "";
  const details = [source[catalog.source], catalog.items.length + " records", age].filter(Boolean);
  return details.join(" · ") + (catalog.error ? " (refresh failed)" : "");
}

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  stabMultiplier: number;
  setStabMultiplier: (value: number) => void;
  effectivityScaling: string;
  setEffectivityScaling: (value: string) => void;
}





export default function SettingsModal({
  isOpen,
  onClose,
  stabMultiplier,
  setStabMultiplier,
  effectivityScaling,
  setEffectivityScaling,
}: SettingsModalProps) {
  const [localStabMultiplier, setLocalStabMultiplier] = useState(stabMultiplier);
  const [localEffectivityScaling, setLocalEffectivityScaling] = useState(effectivityScaling);
  const moves = useAllMoves();
  const abilities = useAllAbilities();
  if (!isOpen) return null;


  const handleSave = () => {
    setStabMultiplier(localStabMultiplier);
    setEffectivityScaling(localEffectivityScaling);
    onClose();
  };

  return (
    <ConsoleDialog title="Settings" kind="settings" size="small" onClose={onClose}>
      <DialogHeading>Settings</DialogHeading>

      {/* STAB Multiplier Input */}
      <div className="mb-2">
        <label className="block mb-1">STAB Multiplier:</label>
        <input
          type="number"
          className="w-full text-center bg-gray-700 border rounded p-1"
          value={localStabMultiplier}
          min={1}
          max={2}
          step={0.01}
          onChange={(e) => setLocalStabMultiplier(parseFloat(e.target.value) || 1.25)}
        />
      </div>

      {/* Effectivity Scaling Dropdown */}
      <div className="mb-2">
        <label className="block mb-1">Effectivity Scaling:</label>
        <Select value={localEffectivityScaling} onValueChange={setLocalEffectivityScaling}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Select Scaling" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Strong">Strong (2x/0.5x)</SelectItem>
            <SelectItem value="Weak">Weak (1.5x/0.75x)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Save & Close Buttons */}
      <div className="flex justify-between mt-4">
        <Button onClick={handleSave} className="bg-green-500 hover:bg-green-600">
          Save
        </Button>
        <Button onClick={onClose} variant="secondary">
          Cancel
        </Button>
      </div>

      <div aria-live="polite" className="mt-4 mb-2 space-y-1 text-xs">
        <p>Moves: {catalogStatus(moves)}</p>
        <p>Abilities: {catalogStatus(abilities)}</p>
      </div>
      <Button
        className="bg-purple-700 hover:bg-purple-800"
        disabled={moves.loading}
        onClick={() => void moves.refreshMoves()}
      >
        Refresh Moves From Notion
      </Button>
    </ConsoleDialog>
  );
}
