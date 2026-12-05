import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { sections } from '@/data/sections';
import { bodyPosition, cameraStop, clamp, smoothstep } from '@/lib/orbit';

describe('orbit math', () => {
  it('keeps the star at origin', () => {
    const star = sections[0].body;
    const out = bodyPosition(star, 42, new Vector3());
    expect(out.toArray()).toEqual([0, 0, 0]);
  });

  it('places orbiting planets at their orbitRadius distance', () => {
    const planet = sections[1].body;
    const out = bodyPosition(planet, 10, new Vector3());
    expect(out.length()).toBeCloseTo(planet.orbitRadius, 4);
  });

  it('clamps cameraStop index within bounds', () => {
    expect(cameraStop(-5)).toEqual(cameraStop(0));
    expect(cameraStop(999)).toEqual(cameraStop(sections.length - 1));
  });

  it('computes smoothstep and clamp accurately', () => {
    expect(smoothstep(-1)).toBe(0);
    expect(smoothstep(0.5)).toBe(0.5);
    expect(smoothstep(2)).toBe(1);
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-2, 0, 3)).toBe(0);
  });
});
