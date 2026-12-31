'use client';

/**
 * Color Variables Manager
 *
 * Editable list of the site's color variables: add, rename, recolor, drag to
 * reorder and delete. Uses the same store as the color picker, so changes show
 * up everywhere at once.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Empty, EmptyDescription, EmptyTitle } from '@/components/ui/empty';
import Icon from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { describeColorVariableUsage, getColorVariableUsage } from '@/lib/color-variable-usage';
import { useColorVariablesStore } from '@/stores/useColorVariablesStore';
import { useComponentsStore } from '@/stores/useComponentsStore';
import { useLayerStylesStore } from '@/stores/useLayerStylesStore';
import { usePagesStore } from '@/stores/usePagesStore';
import type { DragEndEvent } from '@dnd-kit/core';
import type { ColorVariable } from '@/types';
import ColorPicker from './ColorPicker';

const SAVE_DELAY = 400;
const NEW_COLOR_VALUE = '#000000';
const VARIABLE_REFERENCE = /^(?:color:)?var\(--([^)]+)\)$/;

function getNewColorName(variables: ColorVariable[]): string {
  const taken = new Set(variables.map((v) => v.name));
  let name = 'New color';
  for (let n = 2; taken.has(name); n += 1) name = `New color ${n}`;
  return name;
}

/** "#ff0000/50" reads as "#ff0000 50%" */
function formatColorValue(value: string): string {
  const [hex, opacity] = value.split('/');
  return opacity === undefined ? hex : `${hex} ${opacity}%`;
}

export default function ColorVariablesManager() {
  const colorVariables = useColorVariablesStore((s) => s.colorVariables);
  const createColorVariable = useColorVariablesStore((s) => s.createColorVariable);
  const deleteColorVariable = useColorVariablesStore((s) => s.deleteColorVariable);
  const reorderColorVariables = useColorVariablesStore((s) => s.reorderColorVariables);

  const [newId, setNewId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [toDelete, setToDelete] = useState<{ variable: ColorVariable; usage: string | null } | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const handleCreate = async () => {
    setIsCreating(true);
    const created = await createColorVariable(getNewColorName(colorVariables), NEW_COLOR_VALUE);
    setIsCreating(false);
    if (created) setNewId(created.id);
    else toast.error('Failed to create color variable');
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const ids = colorVariables.map((v) => v.id);
    reorderColorVariables(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };

  const handleDeleteClick = (variable: ColorVariable) => {
    const usage = getColorVariableUsage(variable.id, {
      pages: Object.values(usePagesStore.getState().draftsByPageId),
      components: useComponentsStore.getState().components,
      styles: useLayerStylesStore.getState().styles,
    });
    setToDelete({ variable, usage: describeColorVariableUsage(usage) });
  };

  const handleConfirmDelete = async () => {
    if (!toDelete) return;
    if (!(await deleteColorVariable(toDelete.variable.id))) {
      toast.error('Failed to delete color variable');
      throw new Error('Failed to delete color variable');
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0">
      <div className="p-4 flex items-center justify-between border-b">
        <div className="flex items-center gap-2">
          <Icon name="droplet" className="size-3.5 text-muted-foreground" />
          <span className="font-medium">Color variables</span>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={handleCreate}
          disabled={isCreating}
        >
          <Icon name="plus" />
          New color
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {colorVariables.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <Empty>
              <EmptyTitle>No color variables</EmptyTitle>
              <EmptyDescription>
                Create colors you can reuse across the site and change in one place.
              </EmptyDescription>
            </Empty>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[restrictToVerticalAxis, restrictToParentElement]}
            onDragEnd={handleDragEnd}
          >
            <SortableContext items={colorVariables.map((v) => v.id)} strategy={verticalListSortingStrategy}>
              <div className="flex flex-col">
                {colorVariables.map((variable) => (
                  <ColorVariableRow
                    key={variable.id}
                    variable={variable}
                    isNew={variable.id === newId}
                    onDelete={() => handleDeleteClick(variable)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(isOpen) => !isOpen && setToDelete(null)}
        title="Delete color variable"
        description={toDelete && (
          toDelete.usage
            ? `"${toDelete.variable.name}" is used in ${toDelete.usage}. Layers that use it may lose this color.`
            : `Are you sure you want to delete "${toDelete.variable.name}"? It is not used anywhere.`
        )}
        confirmLabel="Delete"
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

interface ColorVariableRowProps {
  variable: ColorVariable;
  /** Just created: focus the name so it can be typed right away */
  isNew: boolean;
  onDelete: () => void;
}

function ColorVariableRow({ variable, isNew, onDelete }: ColorVariableRowProps) {
  const updateColorVariable = useColorVariablesStore((s) => s.updateColorVariable);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: variable.id });

  const [name, setName] = useState(variable.name);
  const [pendingValue, setPendingValue] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const value = pendingValue ?? variable.value;

  useEffect(() => setName(variable.name), [variable.name]);

  useEffect(() => {
    if (isNew) nameInputRef.current?.select();
  }, [isNew]);

  const save = useCallback(async (data: { name?: string; value?: string }) => {
    const result = await updateColorVariable(variable.id, data);
    if (!result) toast.error('Failed to save color variable');
    return !!result;
  }, [updateColorVariable, variable.id]);

  /** Dragging in the picker fires many changes; only the last one is saved */
  const flushValue = useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    const next = pendingRef.current;
    if (next === null) return;
    pendingRef.current = null;
    await save({ value: next });
    if (pendingRef.current === null) setPendingValue(null);
  }, [save]);

  // Save a change still waiting when the dialog closes
  useEffect(() => () => { flushValue(); }, [flushValue]);

  const handleValueChange = (next: string) => {
    // The picker can also pick another variable: copy its color, not the reference
    const referencedId = next.match(VARIABLE_REFERENCE)?.[1];
    const color = referencedId
      ? useColorVariablesStore.getState().getVariableById(referencedId)?.value
      : next;
    if (!color?.startsWith('#')) return;

    pendingRef.current = color;
    setPendingValue(color);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flushValue, SAVE_DELAY);
  };

  const commitName = async () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === variable.name) {
      setName(variable.name);
      return;
    }
    if (!(await save({ name: trimmed }))) setName(variable.name);
  };

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }}
      className="group flex items-center gap-3 px-4 py-2 border-b"
    >
      <button
        type="button"
        className="shrink-0 cursor-grab active:cursor-grabbing text-muted-foreground opacity-50 hover:opacity-100"
        aria-label={`Reorder ${variable.name}`}
        {...attributes}
        {...listeners}
      >
        <Icon name="grip-vertical" className="size-3" />
      </button>

      <ColorPicker
        value={value}
        onChange={handleValueChange}
        solidOnly
        swatchOnly
      />

      <Input
        ref={nameInputRef}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={commitName}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        aria-label="Color name"
        className="flex-1 min-w-0"
        autoComplete="off"
      />

      <span className="w-28 shrink-0 text-xs text-muted-foreground tabular-nums">
        {formatColorValue(value)}
      </span>

      <Button
        size="sm"
        variant="ghost"
        className="size-7 p-0 shrink-0"
        onClick={onDelete}
        aria-label={`Delete ${variable.name}`}
      >
        <Icon name="trash" className="size-3" />
      </Button>
    </div>
  );
}
