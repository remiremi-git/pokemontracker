import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConsoleDialog, DialogHeading } from "@/components/modals/ConsoleDialog";

interface AddTrainerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (name: string, notionId: string | null) => void;
}

export default function AddTrainerModal({
  isOpen,
  onClose,
  onConfirm,
}: AddTrainerModalProps) {
  const [name, setName] = useState("");
  const [notionId, setNotionId] = useState("");

  if (!isOpen) return null;


  const handleSave = () => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    onConfirm(trimmedName, notionId.trim() || null);
    setName("");
    setNotionId("");
    onClose();
  };

  return (
    <ConsoleDialog title="Add Trainer" kind="trainer" size="small" onClose={onClose}>
      <DialogHeading>Add Trainer</DialogHeading>

      <label className="block mb-1">
        Name: <span className="text-red-500">*</span>
      </label>
      <input
        type="text"
        className="w-full bg-gray-700 text-white p-1 rounded text-center mb-3"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />

      <label className="block mb-1">Notion ID (optional):</label>
      <input
        type="text"
        className="w-full bg-gray-700 text-white p-1 rounded text-center"
        value={notionId}
        onChange={(e) => setNotionId(e.target.value)}
        placeholder="e.g., 316e9a6e58548052a154f30c8844ee45"
      />

      <div className="flex justify-between mt-4">
        <Button onClick={onClose} variant="secondary">
          Cancel
        </Button>
        <Button
          onClick={handleSave}
          className={`bg-green-500 hover:bg-green-600 ${!name.trim() ? "opacity-50 cursor-not-allowed" : ""}`}
          disabled={!name.trim()}
        >
          Add
        </Button>
      </div>
    </ConsoleDialog>
  );
}
