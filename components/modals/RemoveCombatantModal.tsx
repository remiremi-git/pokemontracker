import React from "react";
import { Button } from "@/components/ui/button";
import { ConsoleDialog, DialogHeading } from "@/components/modals/ConsoleDialog";

interface RemoveCombatantModalProps {
  isOpen: boolean;
  combatantName: string;
  isCombatant: boolean;
  onConfirm: () => void;
  onSaveToDrawer?: () => void;
  onCancel: () => void;
}

export default function RemoveCombatantModal({
  isOpen,
  combatantName,
  isCombatant,
  onConfirm,
  onSaveToDrawer,
  onCancel,
}: RemoveCombatantModalProps) {
  if (!isOpen) return null;


  return (
    <ConsoleDialog title={`Remove ${combatantName}?`} kind="confirm" size="small" onClose={onCancel}>
      <DialogHeading>
          Remove {combatantName}?
        </DialogHeading>
        <p className="text-center mb-6">
          What would you like to do with this combatant?
        </p>

        <div className="flex justify-between space-x-2">
          <Button
            className="bg-red-600 hover:bg-red-700 w-1/2"
            onClick={onConfirm}
          >
            Delete
          </Button>

          {isCombatant && onSaveToDrawer && (
            <Button
              className="bg-yellow-400 hover:bg-yellow-500 text-black w-1/2"
              onClick={onSaveToDrawer}
            >
              Return to reserves
            </Button>
          )}
        </div>

        <div className="mt-4 flex justify-center">
          <Button onClick={onCancel} variant="secondary">
            Cancel
          </Button>
        </div>
    </ConsoleDialog>
  );
}
