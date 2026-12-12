import React from "react";
import { Button } from "@/components/ui/button";
import TurnDialog from "./TurnDialog";

interface PriorityModalProps {
  isOpen: boolean;
  onClose: () => void;
  combatants: any[];
  selections: Record<string, boolean>;
  setSelections: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  onConfirm: () => void;
}

export default function PriorityModal({
  isOpen,
  onClose,
  combatants,
  selections,
  setSelections,
  onConfirm,
}: PriorityModalProps) {
  if (!isOpen) return null;


  const toggle = (name: string) => {
    setSelections((prev) => ({
      ...prev,
      [name]: !prev[name],
    }));
  };

  return (
    <TurnDialog title="Priority Moves This Round" onClose={onClose}>

      <div className="space-y-2 max-h-64 overflow-y-auto pr-2">
        {combatants.map((c, index) => (
          <label key={c.uid} className="flex items-center space-x-2">
            <input
              type="checkbox"
              checked={!!selections[c.uid]}
              onChange={() => toggle(c.uid)}
            />
            <span>{c.name}{combatants.some(other => other.uid !== c.uid && other.name === c.name) && " · Slot " + (index + 1)}</span>
          </label>
        ))}
      </div>

      <div className="flex justify-between mt-4">
        <Button onClick={onClose} className="bg-gray-600 hover:bg-gray-700">
          Cancel
        </Button>
        <Button onClick={onConfirm} className="bg-blue-600 hover:bg-blue-700">
          Confirm
        </Button>
      </div>
    </TurnDialog>
  );
}
