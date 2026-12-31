'use client';

/**
 * Components Dialog
 *
 * Large pop-up listing every component by folder, opened from the logo menu.
 * Components can be searched, opened for editing, renamed, duplicated, moved,
 * deleted, and checked for where they are used.
 */

import React, { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import Icon from '@/components/ui/icon';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { useComponentFolderGroups, useComponentFolderOrder } from '@/hooks/use-component-folder-order';
import { useEditComponent } from '@/hooks/use-edit-component';
import { useLocalizationMode } from '@/hooks/use-localization-mode';
import { useSessionStorageSet } from '@/hooks/use-session-storage-set';
import { buildComponentCopy } from '@/lib/component-duplicate';
import {
  getComponentFolderKey,
  normalizeComponentFolder,
  renameComponentFolderInOrder,
} from '@/lib/component-folder-utils';
import { triggerThumbnailGeneration, useComponentsStore } from '@/stores/useComponentsStore';
import { useEditorStore } from '@/stores/useEditorStore';
import type { ComponentFolderGroup } from '@/lib/component-folder-utils';
import type { Component } from '@/types';
import ComponentCard from './ComponentCard';
import ComponentFolderList from './ComponentFolderList';
import RenameComponentDialog from './RenameComponentDialog';

interface ComponentsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The single-input name dialog serves three purposes */
type NameDialog =
  | { mode: 'component'; component: Component }
  | { mode: 'new-folder'; component: Component }
  | { mode: 'folder'; folder: string };

interface ComponentUsage {
  component: Component;
  pages: string[];
  components: string[];
}

const NAME_DIALOG_TEXT = {
  component: { title: 'Rename component', placeholder: 'Name', confirmLabel: 'Rename' },
  'new-folder': { title: 'New folder', placeholder: 'Folder name', confirmLabel: 'Create' },
  folder: { title: 'Rename folder', placeholder: 'Folder name', confirmLabel: 'Rename' },
} as const;

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

export default function ComponentsDialog({ open, onOpenChange }: ComponentsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        width="1200px"
        className="h-[80vh]"
        aria-describedby={undefined}
        // Keep canvas shortcuts (e.g. Backspace) from acting on the layer behind the dialog
        onKeyDown={(e) => e.stopPropagation()}
      >
        <ComponentsDialogBody onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ComponentsDialogBody({ onClose }: { onClose: () => void }) {
  const components = useComponentsStore((s) => s.components);
  const renameComponent = useComponentsStore((s) => s.renameComponent);
  const moveComponentToFolder = useComponentsStore((s) => s.moveComponentToFolder);
  const renameComponentFolder = useComponentsStore((s) => s.renameComponentFolder);
  const getDeletePreview = useComponentsStore((s) => s.getDeletePreview);
  const deleteComponent = useComponentsStore((s) => s.deleteComponent);
  const editingComponentId = useEditorStore((s) => s.editingComponentId);
  const { isLocalizing } = useLocalizationMode();
  const editComponent = useEditComponent();

  const folderGroups = useComponentFolderGroups(components);
  const { folderOrder, saveFolderOrder } = useComponentFolderOrder();
  const [collapsedFolders, toggleFolder] = useSessionStorageSet('componentsDialog-collapsedFolders');

  const [search, setSearch] = useState('');
  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const nextNameDialog = useRef<NameDialog | null>(null);
  const [usage, setUsage] = useState<ComponentUsage | null>(null);
  const [toDelete, setToDelete] = useState<ComponentUsage | null>(null);

  const matchingIds = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return null;
    return new Set(components.filter((c) => c.name.toLowerCase().includes(query)).map((c) => c.id));
  }, [components, search]);

  const hasResults = matchingIds ? matchingIds.size > 0 : components.length > 0;

  const handleEdit = async (component: Component) => {
    onClose();
    if (component.id === editingComponentId) return;
    await editComponent(component.id, {
      returnToLayerId: useEditorStore.getState().selectedLayerId ?? undefined,
    });
  };

  const handleDuplicate = async (component: Component) => {
    const { getComponentDraftLayers } = useComponentsStore.getState();
    const payload = buildComponentCopy(
      component,
      components.map((c) => c.name),
      (variant) => (variant.id ? getComponentDraftLayers(component.id, variant.id) : variant.layers)
    );

    try {
      const response = await fetch('/ycode/api/components', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (result.error || !result.data) throw new Error(result.error);

      const copy = result.data as Component;
      const store = useComponentsStore.getState();
      store.setComponents([copy, ...store.components]);
      triggerThumbnailGeneration(copy.id, copy.layers, useComponentsStore.getState().components);
      toast.success(`Created "${copy.name}"`);
    } catch (error) {
      console.error('Failed to duplicate component:', error);
      toast.error('Failed to duplicate component');
    }
  };

  /** Pages and components using a component, or null (with a message) if the check failed */
  const loadUsage = async (component: Component): Promise<ComponentUsage | null> => {
    const preview = await getDeletePreview(component.id);
    if (!preview) {
      toast.error('Could not check where this component is used');
      return null;
    }
    const namesOf = (type: 'page' | 'component') =>
      preview.affectedEntities.filter((e) => e.type === type).map((e) => e.name);
    return { component, pages: namesOf('page'), components: namesOf('component') };
  };

  const handleRenameFolder = async (from: string, to: string | null) => {
    await renameComponentFolder(from, to);
    const nextOrder = renameComponentFolderInOrder(folderOrder, from, to);
    if (nextOrder === folderOrder) return;
    try {
      await saveFolderOrder(nextOrder);
    } catch (error) {
      console.error('Failed to save folder order:', error);
    }
  };

  const handleConfirmName = async (name: string) => {
    if (!nameDialog) return;
    if (nameDialog.mode === 'component') {
      if (name !== nameDialog.component.name) await renameComponent(nameDialog.component.id, name);
    } else if (nameDialog.mode === 'new-folder') {
      await moveComponentToFolder(nameDialog.component.id, name);
    } else {
      await handleRenameFolder(nameDialog.folder, name);
    }
  };

  const handleConfirmDelete = async () => {
    if (!toDelete) return;
    const result = await deleteComponent(toDelete.component.id);
    if (!result.success) {
      toast.error('Failed to delete component');
      throw new Error('Failed to delete component');
    }
  };

  const describeUsage = ({ pages, components: parents }: ComponentUsage) => {
    const parts = [
      pages.length > 0 && plural(pages.length, 'page'),
      parents.length > 0 && plural(parents.length, 'component'),
    ].filter(Boolean);
    return parts.length > 0
      ? `This component is used in ${parts.join(' and ')}.`
      : 'This component is not used anywhere.';
  };

  /**
   * Name dialogs open once the menu has closed. Opened any earlier, the closing
   * menu would take the focus back from the name field.
   */
  const openNameDialog = (event: Event) => {
    if (!nextNameDialog.current) return;
    event.preventDefault();
    setNameDialog(nextNameDialog.current);
    nextNameDialog.current = null;
  };

  const renderFolderActions = ({ folder, label }: ComponentFolderGroup) => {
    if (!folder || isLocalizing) return null;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            className="size-6 p-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 transition-opacity shrink-0"
            aria-label={`Folder actions for ${label}`}
          >
            <Icon name="more" className="size-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onCloseAutoFocus={openNameDialog}>
          <DropdownMenuItem onSelect={() => { nextNameDialog.current = { mode: 'folder', folder }; }}>
            Rename folder
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => handleRenameFolder(folder, null)}>
            Remove folder
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const renderComponent = (component: Component) => {
    const currentFolder = normalizeComponentFolder(component.folder);

    return (
      <ComponentCard
        key={component.id}
        component={component}
        className={matchingIds && !matchingIds.has(component.id) ? 'hidden' : undefined}
        onClick={() => handleEdit(component)}
        onStartRename={isLocalizing ? undefined : () => setNameDialog({ mode: 'component', component })}
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="size-6 p-0 shrink-0"
                aria-label={`Actions for ${component.name}`}
              >
                <Icon name="more" className="size-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onCloseAutoFocus={openNameDialog}>
              <DropdownMenuItem onSelect={() => handleEdit(component)}>Edit</DropdownMenuItem>
              <DropdownMenuItem onSelect={async () => setUsage(await loadUsage(component))}>
                Where it&apos;s used
              </DropdownMenuItem>
              {!isLocalizing && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => { nextNameDialog.current = { mode: 'component', component }; }}>
                    Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => handleDuplicate(component)}>Duplicate</DropdownMenuItem>
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>Move to</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      {folderGroups.map(({ folder, label }) => (
                        <DropdownMenuItem
                          key={getComponentFolderKey(folder)}
                          disabled={folder === currentFolder}
                          onSelect={() => moveComponentToFolder(component.id, folder)}
                        >
                          <Icon name="folder" className="size-3" />
                          {label}
                        </DropdownMenuItem>
                      ))}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={() => { nextNameDialog.current = { mode: 'new-folder', component }; }}>
                        <Icon name="plus" className="size-3" />
                        New folder…
                      </DropdownMenuItem>
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    // The component open in the editor can't be deleted from under it
                    disabled={component.id === editingComponentId}
                    onSelect={async () => setToDelete(await loadUsage(component))}
                  >
                    Delete
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />
    );
  };

  return (
    <>
      <DialogHeader className="-mt-8.75">
        <DialogTitle className="sr-only">Components</DialogTitle>
        <div className="pr-7 -ml-2.5">
          <InputGroup>
            <InputGroupAddon>
              <Icon name="search" className="size-3" />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="Search components..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              autoComplete="off"
            />
          </InputGroup>
        </div>
      </DialogHeader>

      <div className="flex-1 min-h-0 overflow-y-auto -mx-6 px-6 -mb-6">
        {hasResults ? (
          <ComponentFolderList
            groups={folderGroups}
            matchingIds={matchingIds}
            collapsedFolders={collapsedFolders}
            onToggleFolder={toggleFolder}
            renderComponent={renderComponent}
            renderFolderActions={renderFolderActions}
            // The shared list is one column wide; use the room there is here
            className="-mt-5 [&_.grid]:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] [&_.grid]:gap-4"
          />
        ) : (
          <Empty className="h-full">
            <EmptyMedia variant="icon">
              <Icon name="component" className="size-4" />
            </EmptyMedia>
            <EmptyTitle>{matchingIds ? 'No matching components' : 'No components yet'}</EmptyTitle>
            {!matchingIds && (
              <EmptyDescription>
                Right-click a layer and choose Create component to make one.
              </EmptyDescription>
            )}
          </Empty>
        )}
      </div>

      <RenameComponentDialog
        open={!!nameDialog}
        onOpenChange={(isOpen) => !isOpen && setNameDialog(null)}
        onConfirm={handleConfirmName}
        currentName={
          nameDialog?.mode === 'component'
            ? nameDialog.component.name
            : nameDialog?.mode === 'folder' ? nameDialog.folder : ''
        }
        {...NAME_DIALOG_TEXT[nameDialog?.mode ?? 'component']}
      />

      <Dialog open={!!usage} onOpenChange={(isOpen) => !isOpen && setUsage(null)}>
        <DialogContent width="360px" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Where &quot;{usage?.component.name}&quot; is used</DialogTitle>
          </DialogHeader>
          {usage && (
            <div className="flex flex-col gap-3 text-xs max-h-[50vh] overflow-y-auto">
              <p className="text-muted-foreground">{describeUsage(usage)}</p>
              <ul className="flex flex-col gap-2">
                {[
                  ...usage.pages.map((name) => ({ icon: 'page' as const, name })),
                  ...usage.components.map((name) => ({ icon: 'component' as const, name })),
                ].map(({ icon, name }, index) => (
                  <li key={index} className="flex items-center gap-2 min-w-0">
                    <Icon name={icon} className="size-3 shrink-0 text-muted-foreground" />
                    <span className="truncate">{name}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(isOpen) => !isOpen && setToDelete(null)}
        title="Delete component"
        description={toDelete && `Are you sure you want to delete "${toDelete.component.name}"? ${describeUsage(toDelete)}`}
        confirmLabel="Delete"
        onConfirm={handleConfirmDelete}
      />
    </>
  );
}
