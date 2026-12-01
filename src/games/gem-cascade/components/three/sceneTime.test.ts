import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { sceneTimer } from './sceneTime';

describe('sceneTime', () => {
  afterEach(() => vi.restoreAllMocks());

  it('silences only the THREE.Clock deprecation warning (raised inside R3F)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    new THREE.Clock(); // what @react-three/fiber does internally
    expect(warn).not.toHaveBeenCalled();

    THREE.warn('Something else went wrong.');
    expect(warn).toHaveBeenCalledWith('THREE.Something else went wrong.');
  });

  it('advances the shared THREE.Timer', () => {
    sceneTimer.update(1000);
    sceneTimer.update(1250);
    expect(sceneTimer.getDelta()).toBeCloseTo(0.25);
    expect(sceneTimer).toBeInstanceOf(THREE.Timer);
  });
});
