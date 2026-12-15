import { Link } from '@tanstack/react-router';
import { useSnapshot } from 'valtio';

import { Code } from '@v/ui/icon';
import { findCustomStylesheet } from '../../../libs/user-stylesheets/config';
import { $project, $theme } from '../../../stores/accessors';

/**
 * Rules of the stylesheets written by hand are edited there: the custom CSS
 * pane keeps its own copy of the CSS while open, which an edit from here
 * would be overwritten by. It edits only one of them, so the others link
 * nowhere.
 */
export function CustomCssLink({
  path,
  label,
}: {
  path: string;
  label: string;
}) {
  const { projectId } = useSnapshot($project).valueOrThrow();
  const { stylesheets } = useSnapshot($theme).valueOrThrow();
  const content = (
    <>
      <Code className="size-3" aria-hidden />
      {label}
    </>
  );
  if (findCustomStylesheet(stylesheets)?.path !== path) {
    return <span className="inline-flex items-center gap-1">{content}</span>;
  }
  return (
    <Link
      to="/projects/$projectId/custom-css"
      params={{ projectId }}
      search={{ mode: 'css' }}
      className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
    >
      {content}
    </Link>
  );
}
