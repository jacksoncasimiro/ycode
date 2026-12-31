'use client';

/**
 * Variables Dialog
 *
 * Large pop-up for the site's variables, opened from the logo menu: color
 * variables, and the global variables also found in the CMS.
 */

import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useSettingsStore } from '@/stores/useSettingsStore';
import ColorVariablesManager from './ColorVariablesManager';
import GlobalsManager from './GlobalsManager';

interface VariablesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function VariablesDialog({ open, onOpenChange }: VariablesDialogProps) {
  const timezone = useSettingsStore((state) => state.settingsByKey.timezone as string | null) ?? 'UTC';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        width="800px"
        className="h-[80vh] gap-0 p-0 overflow-hidden"
        aria-describedby={undefined}
        // Keep canvas shortcuts (e.g. Backspace) from acting on the layer behind the dialog
        onKeyDown={(e) => e.stopPropagation()}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Variables</DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="colors" className="flex-1 min-h-0 gap-0">
          <div className="p-3 pr-12 border-b">
            <TabsList>
              <TabsTrigger value="colors">Colors</TabsTrigger>
              <TabsTrigger value="globals">Global variables</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="colors" className="flex min-h-0">
            <ColorVariablesManager />
          </TabsContent>
          <TabsContent value="globals" className="flex min-h-0">
            <GlobalsManager timezone={timezone} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
