import { TriangleAlert } from '@v/ui/icon';
import { m } from '../../../generated/paraglide/messages';
import { getLocale } from '../../../generated/paraglide/runtime';
import type { FamilyConflict } from '../../../libs/fonts/family-conflicts';
import type { FontProviderId } from '../../../stores/font-providers';
import { sourceLabel } from './labels';

/**
 * Says that faces of the family would mix with another font of its name, and
 * whether giving them another name would keep them apart.
 */
export function FamilyConflictNotice({
  conflict,
  renamable,
}: {
  conflict: FamilyConflict<FontProviderId>;
  renamable: boolean;
}) {
  const { family, sources, theme } = conflict;
  const list = new Intl.ListFormat(getLocale(), { type: 'conjunction' });
  return (
    <div className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
      <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      <div className="grid gap-0.5">
        {sources.length > 0 && (
          <p>
            {m.fonts_add_conflict_project({
              family,
              sources: list.format(sources.map(sourceLabel)),
            })}
          </p>
        )}
        {theme && <p>{m.fonts_add_conflict_theme({ family })}</p>}
        <p>
          {renamable
            ? m.fonts_add_conflict_rename()
            : m.fonts_add_conflict_mixed()}
        </p>
      </div>
    </div>
  );
}
