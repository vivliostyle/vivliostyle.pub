import { describe, expect, it, vi } from 'vitest';

import { createSandboxImageSaver, ImageRejectedError } from './image-saver';

function setup(limit: number) {
  const writeFile = vi.fn();
  const onOversized = vi.fn();
  const saver = createSandboxImageSaver({
    fileDir: 'chapters',
    writeFile,
    mediaFileSizeLimit: () => limit,
    onOversized,
  });
  return { saver, writeFile, onOversized };
}

const image = (name: string, size: number) =>
  new File([new Uint8Array(size)], name, { type: 'image/png' });

describe('createSandboxImageSaver', () => {
  it('saves an image of exactly the limit', async () => {
    const { saver, writeFile, onOversized } = setup(4);
    const { src } = await saver.saveImage(image('a.png', 4));
    expect(src).toMatch(/^assets\/.+\.png$/);
    expect(writeFile).toHaveBeenCalledOnce();
    expect(onOversized).not.toHaveBeenCalled();
  });

  it('reports and turns away an image over the limit', async () => {
    const { saver, writeFile, onOversized } = setup(4);
    await expect(saver.saveImage(image('big.png', 5))).rejects.toBeInstanceOf(
      ImageRejectedError,
    );
    expect(writeFile).not.toHaveBeenCalled();
    expect(onOversized).toHaveBeenCalledWith({ filename: 'big.png', limit: 4 });
  });
});
