import { describe, it, expect } from 'vitest';
import { LightLeaksEffect } from '../light/lightLeaks';

describe('Task 8: Light Leak Direction Mapping (No Vertical Inversion)', () => {
  const effect = new LightLeaksEffect();

  it('correctly maps top-left, top-right, bottom-left, bottom-right to WebGL texture space', () => {
    // Access private getOriginCoords for direct mathematical verification
    const getOrigin = (effect as any).getOriginCoords.bind(effect);

    const topLeft = getOrigin('top-left');
    expect(topLeft[0]).toBe(0.0);
    expect(topLeft[1]).toBe(1.0); // Top is v=1.0 in GL texture coordinates

    const topRight = getOrigin('top-right');
    expect(topRight[0]).toBe(1.0);
    expect(topRight[1]).toBe(1.0);

    const bottomLeft = getOrigin('bottom-left');
    expect(bottomLeft[0]).toBe(0.0);
    expect(bottomLeft[1]).toBe(0.0); // Bottom is v=0.0 in GL texture coordinates

    const bottomRight = getOrigin('bottom-right');
    expect(bottomRight[0]).toBe(1.0);
    expect(bottomRight[1]).toBe(0.0);

    const center = getOrigin('center');
    expect(center[0]).toBe(0.5);
    expect(center[1]).toBe(0.5);
  });
});
