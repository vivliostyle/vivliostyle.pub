import { ref } from 'valtio';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ApiClient, Limits } from '@v/api-client';
import { DEFAULT_MEDIA_FILE_SIZE_LIMIT } from '../../libs/media';
import { $limits, $session } from '../accessors';
import { startLimits } from './limits';

function fakeApi(limits: () => Promise<Limits>) {
  return ref({
    account: vi.fn(async () => ({ limits: await limits() })),
  } as unknown as ApiClient);
}

function signIn(api: ReturnType<typeof fakeApi>, id = 'alice') {
  $session.api = api;
  $session.user = { id, username: id };
  $session.status = 'authenticated';
}

function signOut() {
  $session.user = null;
  $session.status = 'anonymous';
}

// valtio delivers changes to subscribers after a microtask
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('startLimits', () => {
  const initialApi = $session.api;
  let stop: () => void = () => {};

  afterEach(() => {
    stop();
    signOut();
    $session.api = initialApi;
    $limits.apply({});
  });

  it('takes the limits the server gives the signed-in user', async () => {
    stop = startLimits();
    signIn(fakeApi(async () => ({ mediaFileSize: 1_000 })));
    await settle();
    expect($limits.mediaFileSize).toBe(1_000);
  });

  it('keeps the default for a limit the server leaves out', async () => {
    stop = startLimits();
    signIn(fakeApi(async () => ({})));
    await settle();
    expect($limits.mediaFileSize).toBe(DEFAULT_MEDIA_FILE_SIZE_LIMIT);
  });

  it('goes back to the default on signing out', async () => {
    stop = startLimits();
    signIn(fakeApi(async () => ({ mediaFileSize: 1_000 })));
    await settle();
    signOut();
    await settle();
    expect($limits.mediaFileSize).toBe(DEFAULT_MEDIA_FILE_SIZE_LIMIT);
  });

  it('keeps the default when the limits cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stop = startLimits();
    signIn(
      fakeApi(async () => {
        throw new Error('offline');
      }),
    );
    await settle();
    expect($limits.mediaFileSize).toBe(DEFAULT_MEDIA_FILE_SIZE_LIMIT);
  });

  it('drops an answer that arrives after another user signed in', async () => {
    stop = startLimits();
    let answerAlice: (limits: Limits) => void = () => {};
    signIn(
      fakeApi(() => new Promise((resolve) => (answerAlice = resolve))),
      'alice',
    );
    await settle();
    signIn(
      fakeApi(async () => ({ mediaFileSize: 2_000 })),
      'bob',
    );
    await settle();
    answerAlice({ mediaFileSize: 1_000 });
    await settle();
    expect($limits.mediaFileSize).toBe(2_000);
  });

  it('reads the limits again only when who is signed in changes', async () => {
    const api = fakeApi(async () => ({ mediaFileSize: 1_000 }));
    stop = startLimits();
    signIn(api);
    await settle();
    $session.baseUrl = `${$session.baseUrl}/`;
    await settle();
    expect(api.account).toHaveBeenCalledTimes(1);
  });
});
