export function blurCornerRadius(area: { width: number; height: number }): number {
  return Math.min(12, area.width / 2, area.height / 2);
}

/** Strong, flattened blur without relying on Canvas filter support on mobile. */
export function blurRegion(context: CanvasRenderingContext2D, area: BlurArea): void {
  const { x, y, width, height } = blurBounds(context.canvas, area);
  if (width <= 0 || height <= 0) return;
  const image = context.getImageData(x, y, width, height);
  const pixels = image.data;
  const scratch = new Uint8ClampedArray(pixels.length);
  const radius = Math.max(24, Math.round(Math.max(context.canvas.width, context.canvas.height) / 32));
  const size = radius * 2 + 1;
  // Three separable box passes approximate a strong Gaussian blur in O(pixels).
  // Every pass reads the current image, so overlapping regions never restore
  // detail that a previous blur already removed.
  for (let pass = 0; pass < 3; pass++) {
    for (let row = 0; row < height; row++) {
      const sums = [0, 0, 0];
      for (let offset = -radius; offset <= radius; offset++) {
        const index = (row * width + Math.max(0, Math.min(width - 1, offset))) * 4;
        for (let channel = 0; channel < 3; channel++) sums[channel] += pixels[index + channel];
      }
      for (let column = 0; column < width; column++) {
        const index = (row * width + column) * 4;
        const remove = (row * width + Math.max(0, column - radius)) * 4;
        const add = (row * width + Math.min(width - 1, column + radius + 1)) * 4;
        for (let channel = 0; channel < 3; channel++) {
          scratch[index + channel] = sums[channel] / size;
          sums[channel] += pixels[add + channel] - pixels[remove + channel];
        }
        scratch[index + 3] = 255;
      }
    }
    for (let column = 0; column < width; column++) {
      const sums = [0, 0, 0];
      for (let offset = -radius; offset <= radius; offset++) {
        const index = (Math.max(0, Math.min(height - 1, offset)) * width + column) * 4;
        for (let channel = 0; channel < 3; channel++) sums[channel] += scratch[index + channel];
      }
      for (let row = 0; row < height; row++) {
        const index = (row * width + column) * 4;
        const remove = (Math.max(0, row - radius) * width + column) * 4;
        const add = (Math.min(height - 1, row + radius + 1) * width + column) * 4;
        for (let channel = 0; channel < 3; channel++) {
          pixels[index + channel] = sums[channel] / size;
          sums[channel] += scratch[add + channel] - scratch[remove + channel];
        }
        pixels[index + 3] = 255;
      }
    }
  }
  // putImageData ignores Canvas clipping. Blend only the four rounded corners
  // with their original pixels; the rest of the blurred image needs no mask.
  const cornerRadius = blurCornerRadius({ width, height });
  const cornerSize = Math.ceil(cornerRadius);
  for (const [left, top] of [[0, 0], [width - cornerSize, 0], [0, height - cornerSize], [width - cornerSize, height - cornerSize]]) {
    const original = context.getImageData(x + left, y + top, cornerSize, cornerSize).data;
    for (let row = 0; row < cornerSize; row++) {
      for (let column = 0; column < cornerSize; column++) {
        const px = left + column + .5, py = top + row + .5;
        const dx = Math.max(cornerRadius - px, px - (width - cornerRadius), 0);
        const dy = Math.max(cornerRadius - py, py - (height - cornerRadius), 0);
        const coverage = Math.max(0, Math.min(1, cornerRadius + .5 - Math.hypot(dx, dy)));
        if (coverage === 1) continue;
        const index = ((top + row) * width + left + column) * 4;
        const originalIndex = (row * cornerSize + column) * 4;
        for (let channel = 0; channel < 4; channel++) {
          pixels[index + channel] = pixels[index + channel] * coverage + original[originalIndex + channel] * (1 - coverage);
        }
      }
    }
  }
  context.putImageData(image, x, y);
}
export interface BlurArea { x: number; y: number; width: number; height: number }

export function blurBounds(canvas: HTMLCanvasElement, area: BlurArea): BlurArea {
  const x = Math.max(0, Math.floor(area.x));
  const y = Math.max(0, Math.floor(area.y));
  return { x, y, width: Math.min(canvas.width, Math.ceil(area.x + area.width)) - x, height: Math.min(canvas.height, Math.ceil(area.y + area.height)) - y };
}

