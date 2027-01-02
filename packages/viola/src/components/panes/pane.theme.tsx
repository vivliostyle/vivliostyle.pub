import { Link } from '@tanstack/react-router';
import { useEffect, useId, useState } from 'react';
import { useSnapshot } from 'valtio';

import { Button } from '@v/ui/button';
import { Check, Code, Loader2 } from '@v/ui/icon';
import { Input } from '@v/ui/input';
import { cn } from '@v/ui/lib/utils';
import { m } from '../../generated/paraglide/messages';
import { usePromiseState } from '../../hooks/use-promise-state';
import { $project, $theme } from '../../stores/accessors';
import { officialThemes } from '../../stores/catalog';
import { OfficialThemeCardContent } from '../official-theme-card';
import { createPane, PaneContainer, ScrollOverflow } from './util';

type ThemePaneProperty = object;

declare global {
  interface PanePropertyMap {
    theme: ThemePaneProperty;
  }
}

export const Pane = createPane<ThemePaneProperty>({
  title: () => m.theme_pane_title(),
  content: (props) => (
    <ScrollOverflow>
      <PaneContainer>
        <Content {...props} />
      </PaneContainer>
    </ScrollOverflow>
  ),
});

function InstalledIcon({ className, ...props }: React.ComponentProps<'svg'>) {
  return <Check {...props} strokeWidth={4} className={cn(className)} />;
}

function LoadingIcon({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span {...props} className={cn('size-4 *:size-full', className)}>
      <Loader2 className="animate-spin" />
    </span>
  );
}

function Content(_: ThemePaneProperty) {
  const { projectId } = useSnapshot($project).valueOrThrow();
  // The pane survives navigating to another project's theme route, and the
  // package name typed for the previous project must not carry over.
  return <ProjectThemeContent key={projectId} />;
}

function ProjectThemeContent() {
  const themeSnap = useSnapshot($theme).valueOrThrow();
  const packageNameInputDescriptionId = useId();
  const { value: installedTheme } = usePromiseState(themeSnap.installPromise);
  const { projectId } = useSnapshot($project).valueOrThrow();
  const currentPackageName =
    themeSnap.installingPackageName || installedTheme?.packageName;

  const [packageNameInput, setPackageNameInput] = useState('');
  useEffect(() => {
    if (installedTheme && !(installedTheme.packageName in officialThemes)) {
      setPackageNameInput(installedTheme.packageName);
    }
  }, [installedTheme]);

  return (
    <div className="grid gap-4">
      <section className="grid gap-2">
        <h3 className="text-l font-bold">{m.theme_official_section_title()}</h3>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-2">
          {Object.entries(officialThemes).map(([packageName, theme]) => {
            const isCurrent = packageName === currentPackageName;
            return (
              <li key={packageName}>
                <Button
                  type="button"
                  variant="outline"
                  className={cn(
                    'size-full items-start justify-start whitespace-normal p-3',
                    isCurrent && 'border-primary',
                  )}
                  aria-current={isCurrent || undefined}
                  onClick={() => $theme.valueOrThrow().install(packageName)}
                >
                  <OfficialThemeCardContent
                    className="w-full"
                    theme={theme}
                    indicator={
                      packageName === themeSnap.installingPackageName ? (
                        <LoadingIcon />
                      ) : (
                        <InstalledIcon
                          className={cn(!isCurrent && 'invisible')}
                        />
                      )
                    }
                  />
                </Button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="grid gap-2">
        <h3 className="text-l font-bold">
          {m.theme_install_other_section_title()}
        </h3>
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            const value = e.currentTarget.packageName.value.trim();
            setPackageNameInput(value);
            $theme.valueOrThrow().install(value);
          }}
        >
          <div className="flex items-center gap-2">
            <label className="contents">
              <span className="sr-only">{m.theme_package_name_aria()}</span>
              <div className="relative flex-1 flex">
                <Input
                  type="text"
                  name="packageName"
                  className={cn(
                    'flex-1 pr-8',
                    packageNameInput === currentPackageName && 'border-primary',
                  )}
                  aria-describedby={packageNameInputDescriptionId}
                  value={packageNameInput}
                  onChange={(e) => setPackageNameInput(e.target.value)}
                  disabled={!!themeSnap.installingPackageName}
                />
                <div className="absolute inset-y-0 right-3 my-auto size-4">
                  {themeSnap.installingPackageName === packageNameInput ? (
                    <LoadingIcon />
                  ) : (
                    <InstalledIcon
                      className={cn(
                        'size-full',
                        packageNameInput !== currentPackageName && 'invisible',
                      )}
                    />
                  )}
                </div>
              </div>
            </label>
            <Button type="submit" disabled={!!themeSnap.installingPackageName}>
              {m.theme_install_button()}
            </Button>
          </div>
          <p
            id={packageNameInputDescriptionId}
            className="text-sm text-gray-500"
          >
            {m.theme_package_name_description()}
          </p>
          {themeSnap.installFailure && (
            <p className="text-sm text-destructive" aria-live="polite">
              {m.theme_install_error({
                message: themeSnap.installFailure.message,
              })}
            </p>
          )}
        </form>
      </section>

      <section className="grid gap-2">
        <h3 className="text-l font-bold">
          {m.theme_custom_css_section_title()}
        </h3>
        <p className="text-sm text-gray-500">
          {m.theme_custom_css_description()}
        </p>
        <div>
          <Button asChild variant="outline">
            <Link to="/projects/$projectId/custom-css" params={{ projectId }}>
              <Code aria-hidden />
              {m.theme_edit_custom_css()}
            </Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
