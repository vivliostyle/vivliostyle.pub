import { cn } from '@v/ui/lib/utils';
import { getLocale } from '../generated/paraglide/runtime';
import type { OfficialTheme } from '../stores/official-themes';

/**
 * What the card of an official theme shows. The caller wraps it in the control
 * that picks the theme, such as a button or the label of a radio button, so it
 * holds only elements that are allowed in both.
 */
export function OfficialThemeCardContent({
  theme,
  indicator,
  className,
}: {
  theme: OfficialTheme;
  /** Shown next to the title, such as a mark of the theme in use. */
  indicator?: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={cn('flex flex-col gap-3 text-left', className)}>
      <img
        loading="lazy"
        src={theme.thumbnail}
        alt=""
        className="aspect-[3/4] w-full rounded-sm bg-muted object-contain p-2"
      />
      <span className="grid gap-1">
        <span className="flex items-start gap-2">
          <span className="min-w-0 flex-1 text-sm font-medium wrap-break-word">
            {theme.title}
          </span>
          {indicator}
        </span>
        <span className="text-xs font-normal text-gray-500">
          {theme.description[getLocale()]}
        </span>
      </span>
    </span>
  );
}
