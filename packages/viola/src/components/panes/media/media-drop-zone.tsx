import type React from 'react';
import { useState } from 'react';

import { cn } from '@v/ui/lib/utils';

export interface MediaDropZoneProps {
  label: string;
  onFiles: (files: File[]) => void;
}

export function MediaDropZone({
  label,
  onFiles,
  children,
}: React.PropsWithChildren<MediaDropZoneProps>) {
  const [isDragOver, setIsDragOver] = useState(false);

  const hasFiles = (e: React.DragEvent) =>
    Array.from(e.dataTransfer.types).includes('Files');

  const handleDragOver = (e: React.DragEvent) => {
    if (!hasFiles(e)) {
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) {
      return;
    }
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!hasFiles(e)) {
      return;
    }
    e.preventDefault();
    setIsDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      onFiles(files);
    }
  };

  return (
    <section
      aria-label={label}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        'size-full min-h-0 transition-shadow',
        isDragOver && 'ring-2 ring-inset ring-primary bg-primary/5',
      )}
    >
      {children}
    </section>
  );
}
