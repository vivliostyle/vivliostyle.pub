import { cn } from '@v/ui/lib/utils';
import { getLocale } from '../generated/paraglide/runtime';
import type { OfficialTheme } from '../stores/official-themes';

export function OfficialThemeThumbnail({
  theme,
  className,
}: {
  theme: OfficialTheme;
  className?: string;
}) {
  return (
    <img
      loading="lazy"
      src={theme.thumbnail}
      alt=""
      className={cn(
        'aspect-[3/4] w-full rounded-sm bg-muted object-contain p-2',
        className,
      )}
    />
  );
}

/** Holds only elements that are allowed in the button the caller wraps it in. */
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
      <OfficialThemeThumbnail theme={theme} />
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
