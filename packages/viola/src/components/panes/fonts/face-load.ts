import { useEffect, useState } from 'react';

import { serializeFontFamily } from '../../../libs/fonts/font-css';

// `auto`, which a descriptor may take, is no value of the shorthand
const firstToken = (value: string | undefined) => {
  const token = value?.trim().split(/\s+/)[0];
  return token && token.toLowerCase() !== 'auto' ? token : 'normal';
};

/**
 * The `font` shorthand that selects the face. A range of weights or slopes is
 * met by its lower end; the shorthand takes no percentage of stretch, which
 * leaves faces that differ only in it to the nearest.
 */
export function fontShorthandOf(
  family: string,
  descriptors: Readonly<Record<string, string>>,
) {
  const style = firstToken(descriptors['font-style']);
  const weight = firstToken(descriptors['font-weight']);
  return `${style} ${weight} 16px ${serializeFontFamily(family)}`;
}

export type FaceLoadState = 'loading' | 'loaded' | 'failed' | 'absent';

/**
 * Whether the app's document could load the face for `text`. `absent` when
 * the document has no face to load, as before the project's font rules reach
 * it; a font of the same name installed on the device is not told apart from
 * one the project defines. `revision` changes whenever the rules the document
 * has may have.
 */
export function useFaceLoadState(
  font: string,
  text: string,
  revision: unknown,
): FaceLoadState {
  const [checked, setChecked] = useState<{
    state: FaceLoadState;
    inputs: readonly unknown[];
  }>();

  useEffect(() => {
    let cancelled = false;
    const settle = (state: FaceLoadState) => {
      if (!cancelled) {
        setChecked({ state, inputs: [font, text, revision] });
      }
    };
    document.fonts.load(font, text).then(
      (faces) => {
        if (faces.length === 0) {
          settle('absent');
        } else {
          settle(
            faces.some((face) => face.status === 'error') ? 'failed' : 'loaded',
          );
        }
      },
      () => settle('failed'),
    );
    return () => {
      cancelled = true;
    };
  }, [font, text, revision]);

  if (!checked) {
    return 'loading';
  }
  const current = [font, text, revision].every(
    (input, i) => input === checked.inputs[i],
  );
  // A face loaded or failed keeps its state while a later check runs, so it
  // does not flicker; one found absent may have come in since and be loading
  return current || checked.state !== 'absent' ? checked.state : 'loading';
}
