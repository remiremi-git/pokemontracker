import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConsoleDialog, DialogHeading } from "@/components/modals/ConsoleDialog";

interface DirectDamageModalProps {
  isOpen: boolean;
  onClose: () => void;
  combatant: any;
  applyDamage: (damage: number) => void;
}

const DirectDamageModal: React.FC<DirectDamageModalProps> = ({
  isOpen,
  onClose,
  combatant,
  applyDamage,
}) => {
  const [customDamage, setCustomDamage] = useState<number | "">("");
  if (!isOpen || !combatant) return null;


  const maxHP = combatant.totalStats.maxHP;
  const damageAmounts = [
    { fraction: 1 / 16, label: "1/16" },
    { fraction: 1 / 8, label: "1/8" },
    { fraction: 1 / 4, label: "1/4" },
    { fraction: 1 / 2, label: "1/2" },
  ];



  return (
    <ConsoleDialog title="Apply Direct Damage" kind="damage" size="small" onClose={onClose}>
      <DialogHeading>Apply Direct Damage</DialogHeading>
      <p className="mb-4">{combatant.name} (Max HP: {maxHP})</p>

      {/* Quick damage buttons */}
      <div className="flex flex-wrap gap-2 justify-center mb-4">
        {damageAmounts.map(({ fraction, label }) => (
          <Button
            key={label}
            onClick={() => applyDamage(Math.floor(maxHP * fraction))}
            className="bg-red-500 hover:bg-red-600"
          >
            {label}
          </Button>
        ))}
      </div>

      {/* Manual Damage Input */}
      <div className="flex flex-col items-center mt-4 border-t border-gray-600 pt-4">
        <label className="mb-2 text-sm">Enter Custom Damage:</label>
        <input
          type="number"
          className="w-20 p-1 text-center bg-gray-700 text-white border border-gray-500 rounded"
          value={customDamage}
          onChange={(e) => setCustomDamage(e.target.value ? parseInt(e.target.value) : "")}
        />
        <Button
          onClick={() => {
            if (customDamage && customDamage > 0) {
              applyDamage(customDamage);
              setCustomDamage("");
            }
          }}
          className="mt-2 bg-red-500 hover:bg-red-600"
        >
          Apply
        </Button>
      </div>

      <div className="mt-4 flex justify-center">
        <Button onClick={onClose}>Close</Button>
      </div>
    </ConsoleDialog>
  );
};

export default DirectDamageModal;
