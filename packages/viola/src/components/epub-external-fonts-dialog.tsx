import { Button } from '@v/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@v/ui/dialog';
import { m } from '../generated/paraglide/messages';
import type { ExternalStylesheetFonts } from '../libs/fonts/external-stylesheets';
import { type FontProviderId, fontProviders } from '../stores/font-providers';

export function EpubExternalFontsDialog({
  stylesheets,
  open,
  onOpenChange,
}: {
  stylesheets: readonly ExternalStylesheetFonts<FontProviderId>[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.side_menu_epub_external_fonts_title()}</DialogTitle>
          <DialogDescription>
            {m.side_menu_epub_external_fonts_description()}
          </DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {stylesheets.map(({ url, providerId, families }) => {
            const provider = fontProviders.find((it) => it.id === providerId);
            return (
              <li key={url} className="break-all">
                {families.length > 0
                  ? families.join(', ')
                  : m.side_menu_epub_external_fonts_unknown({ url })}
                {provider && (
                  <span className="text-muted-foreground">
                    {` (${provider.name})`}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <DialogFooter>
          <DialogClose asChild>
            <Button>{m.side_menu_epub_external_fonts_close()}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
