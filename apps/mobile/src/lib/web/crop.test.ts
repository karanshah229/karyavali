import { clampCrop } from './crop';

describe('clampCrop', () => {
  it('lets a wide photo slide sideways only', () => {
    expect(clampCrop({ x: 5, y: 5, zoom: 1 }, 2)).toEqual({ x: 0.5, y: 0, zoom: 1 });
  });
  it('gives more room when zoomed, and limits the zoom', () => {
    expect(clampCrop({ x: -9, y: 9, zoom: 2 }, 1)).toEqual({ x: -0.5, y: 0.5, zoom: 2 });
    expect(clampCrop({ x: 0, y: 0, zoom: 9 }, 1).zoom).toBe(4);
    expect(clampCrop({ x: 0, y: 0, zoom: 0.2 }, 1).zoom).toBe(1);
  });
});
