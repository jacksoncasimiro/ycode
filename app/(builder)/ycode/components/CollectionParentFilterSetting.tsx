'use client';

/**
 * Collection Parent Filter Setting
 *
 * For a collection list inside a component: show only the items linked to the
 * CMS item the component is placed in, instead of the whole collection.
 */

import React, { useMemo } from 'react';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { getCollectionParentLinks, setCollectionParentLink } from '@/lib/collection-parent-filter';
import { useCollectionsStore } from '@/stores/useCollectionsStore';
import type { CollectionVariable } from '@/types';
import ToggleGroup from './ToggleGroup';

interface CollectionParentFilterSettingProps {
  collectionVariable: CollectionVariable;
  onChange: (collectionVariable: CollectionVariable) => void;
}

export default function CollectionParentFilterSetting({
  collectionVariable,
  onChange,
}: CollectionParentFilterSettingProps) {
  const fields = useCollectionsStore((s) => s.fields);
  const collections = useCollectionsStore((s) => s.collections);
  const links = useMemo(
    () => getCollectionParentLinks(collectionVariable.id, fields, collections),
    [collectionVariable.id, fields, collections]
  );

  const activeFieldId = collectionVariable.source_field_id;
  const setLink = (fieldId: string | null) =>
    onChange(setCollectionParentLink(collectionVariable, links.find((l) => l.fieldId === fieldId) ?? null));

  return (
    <>
      <div className="grid grid-cols-3">
        <Label variant="muted">Filter by parent item</Label>
        <div className="col-span-2 *:w-full">
          <ToggleGroup
            options={[
              { label: 'Off', value: false },
              { label: 'On', value: true },
            ]}
            value={!!activeFieldId}
            onChange={(isOn) => setLink(isOn ? links[0]?.fieldId ?? null : null)}
            disabled={links.length === 0 && !activeFieldId}
          />
          <p className="text-xs text-muted-foreground mt-1">
            {links.length === 0 && !activeFieldId
              ? 'Needs a reference field between this collection and another one.'
              : 'Shows only the items linked to the CMS item this component is placed in.'}
          </p>
        </div>
      </div>

      {activeFieldId && (
        // Full width, because two collection names rarely fit beside the label
        <div className="flex flex-col gap-2">
          <Label variant="muted">Filtered by</Label>
          <div className="*:w-full">
            <Select value={activeFieldId} onValueChange={setLink}>
              <SelectTrigger>
                <SelectValue placeholder="Select..." />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {links.map((link) => (
                    <SelectItem key={link.fieldId} value={link.fieldId}>{link.label}</SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
    </>
  );
}
