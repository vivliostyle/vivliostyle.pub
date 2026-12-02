import basex from 'base-x';

// Links shared before base64url was used hold base62, whose conversion is
// quadratic in the length of the text; they are only decoded.
const base62 = basex(
  '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ',
);

// Not a base62 digit, so a legacy value never starts with it.
const base64UrlPrefix = '-';

const chunkSize = 0x8000;

export function encodeSearchText(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return (
    base64UrlPrefix +
    btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  );
}

/** Returns `undefined` when the value is not text encoded for a link. */
export function decodeSearchText(value: string): string | undefined {
  try {
    const bytes = value.startsWith(base64UrlPrefix)
      ? Uint8Array.from(
          atob(
            value
              .slice(base64UrlPrefix.length)
              .replace(/[-_]/g, (c) => (c === '-' ? '+' : '/')),
          ),
          (c) => c.charCodeAt(0),
        )
      : base62.decode(value);
    return new TextDecoder().decode(bytes);
  } catch {
    return undefined;
  }
}
