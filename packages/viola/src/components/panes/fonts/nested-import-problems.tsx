import { m } from '../../../generated/paraglide/messages';
import {
  MAX_IMPORT_DEPTH,
  MAX_IMPORTED_STYLESHEETS,
} from '../../../libs/fonts/stylesheet-tree';

type NestedImportFailure = { url: string } & (
  | { kind: 'fetch'; message: string }
  | { kind: 'unsupported-scheme' | 'limit' }
);

/** Says which stylesheets that an external stylesheet imports were not read. */
export function NestedImportProblems({
  failures,
}: {
  failures: readonly NestedImportFailure[];
}) {
  const leftOut = failures.filter((it) => it.kind === 'limit').length;
  return (
    <>
      {failures.map(
        (failure) =>
          failure.kind !== 'limit' && (
            <p key={failure.url} className="text-xs break-all text-destructive">
              {failure.kind === 'fetch'
                ? m.fonts_nested_import_failed({
                    url: failure.url,
                    message: failure.message,
                  })
                : m.fonts_nested_import_unsupported_scheme({
                    url: failure.url,
                  })}
            </p>
          ),
      )}
      {leftOut > 0 && (
        <p className="text-xs text-destructive">
          {m.fonts_nested_import_limit({
            count: leftOut,
            depth: MAX_IMPORT_DEPTH,
            max: MAX_IMPORTED_STYLESHEETS,
          })}
        </p>
      )}
    </>
  );
}
