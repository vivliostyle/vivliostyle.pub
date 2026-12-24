import { useNavigate } from '@tanstack/react-router';
import { useMolecule } from 'bunshi/react';
import { invariant } from 'outvariant';
import { useCallback, useState, useTransition } from 'react';
import { useSnapshot } from 'valtio';

import { Button } from '@v/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@v/ui/command';
import { LoadingUI } from '@v/ui/custom/loading-ui';
import { ChevronDownIcon } from '@v/ui/icon';
import { Input } from '@v/ui/input';
import { Label } from '@v/ui/label';
import { cn } from '@v/ui/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@v/ui/popover';
import { RadioGroup, RadioGroupItem } from '@v/ui/radio';
import { m } from '../../../generated/paraglide/messages';
import { getLocale } from '../../../generated/paraglide/runtime';
import { useLiveInputField } from '../../../hooks/use-live-field';
import { usePromiseState } from '../../../hooks/use-promise-state';
import { getLanguageNames } from '../../../libs/language-names';
import { $draftProject, $project } from '../../../stores/accessors';
import { setupProjectFromDraft } from '../../../stores/actions/setup-project-from-draft';
import { officialThemes } from '../../../stores/catalog';
import { OfficialThemeCardContent } from '../../official-theme-card';
import { TemplateStoreMolecule } from './store';

function BookTitleInput({ children }: React.PropsWithChildren) {
  const inputProps = useLiveInputField(
    () => $draftProject.valueOrThrow().bibliography.title,
    {
      onSave: (value) => {
        const title = value.trim();
        $draftProject.valueOrThrow().bibliography.title = title;
        return title;
      },
    },
  );

  return (
    <label className="grid gap-2">
      {children}
      <div>
        <Input type="text" name="bookTitle" {...inputProps} />
      </div>
    </label>
  );
}

function AuthorInput({ children }: React.PropsWithChildren) {
  const inputProps = useLiveInputField(
    () => $draftProject.valueOrThrow().bibliography.author,
    {
      onSave: (value) => {
        const author = value.trim();
        $draftProject.valueOrThrow().bibliography.author = author;
        return author;
      },
    },
  );

  return (
    <label className="grid gap-2">
      {children}
      <div>
        <Input type="text" name="author" {...inputProps} />
      </div>
    </label>
  );
}

function LanguageSelect({ children }: React.PropsWithChildren) {
  const snap = useSnapshot($draftProject).valueOrThrow();
  const [open, setOpen] = useState(false);
  const languageNames = getLanguageNames(getLocale());
  const languageName = languageNames.nameOf(snap.bibliography.language);

  const handleSelect = useCallback((value: string) => {
    setOpen(false);
    $draftProject.valueOrThrow().bibliography.language = value;
  }, []);

  return (
    <div className="grid gap-2">
      {children}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          role="combobox"
          className={cn(
            "border-input focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:bg-input/30 dark:hover:bg-input/50 flex w-fit items-center justify-between gap-2 rounded-md border bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 data-[size=default]:h-9 data-[size=sm]:h-8 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-2 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
            'relative w-xs has-focus-visible:border-ring',
          )}
        >
          <input
            type="text"
            name="language"
            value={snap.bibliography.language}
            tabIndex={-1}
            className="sr-only inset-0 size-auto pointer-events-none"
          />
          {languageName ? (
            <span className="truncate">{languageName}</span>
          ) : (
            <span className="text-muted-foreground">
              {m.new_project_language_placeholder()}
            </span>
          )}
          <ChevronDownIcon className="ml-2 size-4 shrink-0 opacity-50" />
        </PopoverTrigger>
        <PopoverContent className="w-xs p-0">
          <Command>
            <CommandInput
              placeholder={m.new_project_language_search_placeholder()}
            />
            <CommandList>
              <CommandEmpty>{m.new_project_language_empty()}</CommandEmpty>
              <CommandGroup>
                {languageNames.options.map(({ code, name }) => (
                  <CommandItem
                    key={code}
                    value={code}
                    keywords={[name]}
                    onSelect={handleSelect}
                  >
                    <span>
                      {name}{' '}
                      <span
                        aria-hidden="true"
                        className="text-muted-foreground whitespace-nowrap"
                      >
                        ({code})
                      </span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

function ThemeSelect({ children }: React.PropsWithChildren) {
  const snap = useSnapshot($draftProject).valueOrThrow();
  const { value: installedTheme } = usePromiseState(snap.theme.installPromise);
  const currentPackageName =
    snap.theme.installingPackageName || installedTheme?.packageName;

  const handleSelect = useCallback((value: string) => {
    $draftProject.valueOrThrow().theme.install(value);
  }, []);

  return (
    <div className="grid gap-2">
      {children}
      <RadioGroup
        className="gap-2 grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]"
        value={currentPackageName}
        onValueChange={handleSelect}
      >
        {Object.entries(officialThemes).map(([value, theme]) => (
          <Label
            key={value}
            className="relative cursor-pointer items-start rounded-md border border-input bg-background p-3 shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground has-checked:border-primary"
          >
            <OfficialThemeCardContent
              className="w-full"
              theme={theme}
              indicator={<RadioGroupItem value={value} required />}
            />
          </Label>
        ))}
      </RadioGroup>
    </div>
  );
}

export function ProjectDetailForm() {
  const { templateStoreProxy } = useMolecule(TemplateStoreMolecule);
  const [isPending, startTransition] = useTransition();
  const navigate = useNavigate();

  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        const templateValue = templateStoreProxy.selected;
        if (!templateValue) {
          return;
        }
        startTransition(async () => {
          const { projectId } = await setupProjectFromDraft({ templateValue });
          const project = $project.valueOrThrow();
          const contentId = project.content.readingOrder[0];
          const file = project.content.files.get(contentId);
          invariant(file, 'First content file not found');
          navigate({
            to: '/projects/$projectId/edit/$',
            params: {
              projectId,
              _splat: file.filename,
            },
            replace: true,
          });
        });
      }}
    >
      <section className="grid gap-4">
        <h3 className="text-xl font-bold">
          {m.new_project_details_section_title()}
        </h3>

        <p className="text-sm">{m.new_project_details_optional_note()}</p>

        <BookTitleInput>
          <span className="text-l font-bold">
            {m.new_project_book_title_label()}
          </span>
        </BookTitleInput>

        <AuthorInput>
          <span className="text-l font-bold">
            {m.new_project_author_label()}
          </span>
        </AuthorInput>

        <LanguageSelect>
          <span className="text-l font-bold">
            {m.new_project_language_label()}
          </span>
        </LanguageSelect>

        <ThemeSelect>
          <span className="text-l font-bold">
            {m.new_project_theme_label()}
          </span>
        </ThemeSelect>
      </section>

      <Button type="submit" loading={isPending}>
        <span>{m.new_project_submit_button()}</span>
        <LoadingUI>{m.new_project_submit_loading()}</LoadingUI>
      </Button>
    </form>
  );
}
