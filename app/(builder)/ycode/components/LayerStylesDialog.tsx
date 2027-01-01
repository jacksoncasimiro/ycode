'use client';

/**
 * Layer Styles Dialog
 *
 * Large pop-up listing every saved layer style by type, opened from the logo
 * menu. Styles can be searched, renamed, duplicated, deleted, and followed to
 * the layers that use them.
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
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Empty, EmptyDescription, EmptyTitle } from '@/components/ui/empty';
import Icon from '@/components/ui/icon';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { useEditComponent } from '@/hooks/use-edit-component';
import { useEditorActions } from '@/hooks/use-editor-url';
import { useLiveLayerStyleUpdates } from '@/hooks/use-live-layer-style-updates';
import { getComponentCopyName } from '@/lib/component-duplicate';
import { isStyleGroupCompatible } from '@/lib/layer-style-groups';
import { getLayerStylePreview } from '@/lib/layer-style-preview';
import { detachStyleAcrossStores } from '@/lib/layer-style-store-utils';
import { describeLayerStyleUsage, getLayerStyleUsage } from '@/lib/layer-style-usage';
import { useColorVariablesStore } from '@/stores/useColorVariablesStore';
import { useComponentsStore } from '@/stores/useComponentsStore';
import { useEditorStore } from '@/stores/useEditorStore';
import { useLayerStylesStore } from '@/stores/useLayerStylesStore';
import { usePagesStore } from '@/stores/usePagesStore';
import type { LayerStyleUsagePlace } from '@/lib/layer-style-usage';
import type { LayerStyle } from '@/types';
import RenameComponentDialog from './RenameComponentDialog';

interface LayerStylesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const GROUPS = [
  { key: 'text', label: 'Text' },
  { key: 'block', label: 'Blocks' },
  { key: 'button', label: 'Buttons and links' },
  { key: 'media', label: 'Media' },
  { key: 'form', label: 'Forms' },
  { key: 'list', label: 'Lists' },
  { key: 'table', label: 'Tables' },
];
const OTHER_GROUP = { key: 'other', label: 'Any element' };

function getGroupKey(style: LayerStyle): string {
  if (!style.group) return OTHER_GROUP.key;
  return GROUPS.find(({ key }) => isStyleGroupCompatible(style.group, key))?.key ?? OTHER_GROUP.key;
}

export default function LayerStylesDialog({ open, onOpenChange }: LayerStylesDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        width="800px"
        className="h-[80vh]"
        aria-describedby={undefined}
        // Keep canvas shortcuts (e.g. Backspace) from acting on the layer behind the dialog
        onKeyDown={(e) => e.stopPropagation()}
      >
        <LayerStylesDialogBody onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function LayerStylesDialogBody({ onClose }: { onClose: () => void }) {
  const styles = useLayerStylesStore((s) => s.styles);
  const createStyle = useLayerStylesStore((s) => s.createStyle);
  const renameStyle = useLayerStylesStore((s) => s.renameStyle);
  const deleteStyle = useLayerStylesStore((s) => s.deleteStyle);
  const colorVariables = useColorVariablesStore((s) => s.colorVariables);
  const pages = usePagesStore((s) => s.pages);
  const draftsByPageId = usePagesStore((s) => s.draftsByPageId);
  const components = useComponentsStore((s) => s.components);
  const componentDrafts = useComponentsStore((s) => s.componentDrafts);
  const liveUpdates = useLiveLayerStyleUpdates();
  const { navigateToLayers } = useEditorActions();
  const editComponent = useEditComponent();

  const [search, setSearch] = useState('');
  const [toRename, setToRename] = useState<LayerStyle | null>(null);
  const nextToRename = useRef<LayerStyle | null>(null);
  const [usageStyleId, setUsageStyleId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<LayerStyle | null>(null);

  const usage = useMemo(() => getLayerStyleUsage([
    ...pages.map((page) => ({
      type: 'page' as const,
      id: page.id,
      name: page.name,
      trees: [{ layers: draftsByPageId[page.id]?.layers ?? [] }],
    })),
    ...components.map((component) => ({
      type: 'component' as const,
      id: component.id,
      name: component.name,
      trees: component.variants?.length
        ? component.variants.map((variant) => ({
          variantId: variant.id,
          layers: componentDrafts[component.id]?.[variant.id] ?? variant.layers ?? [],
        }))
        : [{ layers: component.layers ?? [] }],
    })),
  ]), [pages, draftsByPageId, components, componentDrafts]);

  const groups = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matching = styles
      .filter((style) => style.name.toLowerCase().includes(query))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return [...GROUPS, OTHER_GROUP]
      .map((group) => ({ ...group, styles: matching.filter((style) => getGroupKey(style) === group.key) }))
      .filter((group) => group.styles.length > 0);
  }, [styles, search]);

  const usageStyle = styles.find((style) => style.id === usageStyleId);
  const usagePlaces = (usageStyleId && usage.get(usageStyleId)) || [];

  const handleOpenPlace = async (place: LayerStyleUsagePlace) => {
    onClose();
    const {
      editingComponentId,
      selectedLayerId,
      setCurrentPageId,
      setEditingComponentId,
      setEditingComponentVariantId,
      setSelectedLayerId,
    } = useEditorStore.getState();

    if (place.type === 'page') {
      if (editingComponentId) setEditingComponentId(null, null);
      setCurrentPageId(place.id);
      setSelectedLayerId(place.layerId);
      navigateToLayers(place.id, undefined, 'design', place.layerId);
      return;
    }
    if (place.id === editingComponentId) {
      if (place.variantId) setEditingComponentVariantId(place.variantId);
      setSelectedLayerId(place.layerId);
      return;
    }
    await editComponent(place.id, {
      returnToLayerId: selectedLayerId ?? undefined,
      initialSelectionLayerId: place.layerId,
      variantId: place.variantId,
    });
  };

  const handleRename = async (name: string) => {
    if (!toRename || name === toRename.name) return;
    await renameStyle(toRename.id, name);
    if (useLayerStylesStore.getState().getStyleById(toRename.id)?.name !== name) {
      toast.error('Failed to rename layer style');
      return;
    }
    liveUpdates.broadcastStyleUpdate(toRename.id, { name });
  };

  const handleDuplicate = async (style: LayerStyle) => {
    const copy = await createStyle(
      getComponentCopyName(style.name, styles.map((s) => s.name)),
      style.classes,
      style.design,
      style.group
    );
    if (!copy) {
      toast.error('Failed to duplicate layer style');
      return;
    }
    liveUpdates.broadcastStyleCreate(copy);
    toast.success(`Created "${copy.name}"`);
  };

  const handleConfirmDelete = async () => {
    if (!toDelete) return;
    const result = await deleteStyle(toDelete.id);
    if (!result.success) {
      toast.error('Failed to delete layer style');
      throw new Error('Failed to delete layer style');
    }
    detachStyleAcrossStores(toDelete.id);
    liveUpdates.broadcastStyleDelete(toDelete.id);
  };

  const renderStyle = (style: LayerStyle) => {
    const { backdrop, sample, summary } = getLayerStylePreview(style, colorVariables);
    const usedIn = describeLayerStyleUsage(usage.get(style.id) ?? []);

    return (
      <li key={style.id} className="flex items-center gap-3 py-2 border-b last:border-b-0">
        <div
          className="w-16 h-10 shrink-0 rounded-md overflow-hidden flex items-center justify-center"
          style={{ backgroundColor: backdrop }}
          aria-hidden
        >
          <span className="px-2 py-1 text-sm leading-none" style={sample}>Aa</span>
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span
            className="truncate text-xs font-medium"
            title={style.name}
            onDoubleClick={() => setToRename(style)}
          >
            {style.name}
          </span>
          <span className="truncate text-xs text-muted-foreground" title={style.classes}>{summary || '—'}</span>
        </div>

        <Button
          size="sm"
          variant="ghost"
          className="shrink-0 text-muted-foreground"
          disabled={!usedIn}
          onClick={() => setUsageStyleId(style.id)}
        >
          {usedIn ?? 'Not used'}
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              variant="ghost"
              className="size-6 p-0 shrink-0"
              aria-label={`Actions for ${style.name}`}
            >
              <Icon name="more" className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            // Opened any earlier, the closing menu would take the focus back from the name field
            onCloseAutoFocus={(event) => {
              if (!nextToRename.current) return;
              event.preventDefault();
              setToRename(nextToRename.current);
              nextToRename.current = null;
            }}
          >
            <DropdownMenuItem disabled={!usedIn} onSelect={() => setUsageStyleId(style.id)}>
              Where it&apos;s used
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => { nextToRename.current = style; }}>Rename</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => handleDuplicate(style)}>Duplicate</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setToDelete(style)}>Delete</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </li>
    );
  };

  const deleteUsage = toDelete && describeLayerStyleUsage(usage.get(toDelete.id) ?? []);

  return (
    <>
      <DialogHeader className="-mt-8.75">
        <DialogTitle className="sr-only">Layer styles</DialogTitle>
        <div className="pr-7 -ml-2.5">
          <InputGroup>
            <InputGroupAddon>
              <Icon name="search" className="size-3" />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="Search layer styles..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              autoComplete="off"
            />
          </InputGroup>
        </div>
      </DialogHeader>

      <div className="flex-1 min-h-0 overflow-y-auto -mx-6 px-6 -mb-6 pb-6">
        {groups.length > 0 ? (
          <div className="flex flex-col gap-6">
            {groups.map((group) => (
              <section key={group.key}>
                <h3 className="text-xs text-muted-foreground pb-1">{group.label}</h3>
                <ul>{group.styles.map(renderStyle)}</ul>
              </section>
            ))}
          </div>
        ) : (
          <Empty className="h-full">
            <EmptyTitle>{styles.length > 0 ? 'No matching layer styles' : 'No layer styles yet'}</EmptyTitle>
            {styles.length === 0 && (
              <EmptyDescription>
                Select a layer and click New at the top of the Design tab to make one.
              </EmptyDescription>
            )}
          </Empty>
        )}
      </div>

      <RenameComponentDialog
        open={!!toRename}
        onOpenChange={(isOpen) => !isOpen && setToRename(null)}
        onConfirm={handleRename}
        currentName={toRename?.name}
        title="Rename layer style"
      />

      <Dialog open={!!usageStyle} onOpenChange={(isOpen) => !isOpen && setUsageStyleId(null)}>
        <DialogContent width="360px" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Where &quot;{usageStyle?.name}&quot; is used</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-1 max-h-[50vh] overflow-y-auto -mx-2">
            {usagePlaces.map((place) => (
              <Button
                key={place.id}
                size="sm"
                variant="ghost"
                className="justify-start gap-2 min-w-0"
                onClick={() => handleOpenPlace(place)}
              >
                <Icon name={place.type} className="size-3 shrink-0 text-muted-foreground" />
                <span className="truncate">{place.name}</span>
                <span className="ml-auto shrink-0 text-muted-foreground">
                  {place.count} {place.count === 1 ? 'layer' : 'layers'}
                </span>
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(isOpen) => !isOpen && setToDelete(null)}
        title="Delete layer style"
        description={toDelete && (deleteUsage
          ? `"${toDelete.name}" is used in ${deleteUsage}. Layers with no other style keep their look; layers that combine it with other styles lose its settings.`
          : `Are you sure you want to delete "${toDelete.name}"? It is not used anywhere.`)}
        confirmLabel="Delete"
        onConfirm={handleConfirmDelete}
      />
    </>
  );
}
