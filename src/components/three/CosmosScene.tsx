'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { PerformanceMonitor, Stars } from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import CameraRig from './CameraRig';
import Nebula from './Nebula';
import Planet from './Planet';
import Star from './Star';
import { sections } from '@/data/sections';
import { useCosmos } from '@/lib/store';

interface CosmosSceneProps {
  /** Scales down star count and disables post-processing on weaker devices. */
  quality: 'high' | 'low';
  /** Called if the browser drops the WebGL context so the backdrop can fall back. */
  onContextLost?: () => void;
}

/** Upper bound on the resolution the scene is ever rendered at. The scene is
 *  fill-rate bound, not geometry bound, so every 0.25 here costs real frames. */
const MAX_DPR = { high: 1.5, low: 1 } as const;

/** Long enough to skip the first few frames, which are always unrepresentative,
 *  and no longer. An earlier version waited twelve seconds here on the theory
 *  that startup was dominated by shader compilation; measurement put the
 *  compile at 7ms, so the wait was only ever delaying the moment the scene
 *  became smooth. */
const SETTLE_MS = 2_000;

/** Full-DPR `onChange` cycles required in a row before post-processing is
 *  switched on. A single `factor === 1` reading is measured *without* bloom's
 *  cost, so acting on it can enable the pass right before it tanks the frame
 *  rate — which trips the drop-and-ban path and permanently loses bloom on a
 *  GPU that could have sustained it at a lower resolution. Requiring a streak
 *  filters out those transient good readings. */
const HEADROOM_STREAK = 3;

/** Scales render resolution to what the GPU sustains, and reports the two
 *  extremes so the caller can decide about post-processing.
 *
 *  Device class is guessed from CPU core count (see lib/device.ts), which says
 *  nothing about the GPU — an 8-core desktop with weak graphics reports as
 *  `high`. Measuring real frame times is the only heuristic that holds. */
function AdaptiveQuality({
  max,
  onHeadroom,
  onStrain,
}: {
  max: number;
  onHeadroom: () => void;
  onStrain: () => void;
}) {
  const setDpr = useThree((state) => state.setDpr);
  // Consecutive full-DPR readings. Reset the moment headroom slips, so only a
  // sustained run clears HEADROOM_STREAK.
  const headroomStreak = useRef(0);

  return (
    <PerformanceMonitor
      // factor is 0 when frame times are bad and 1 when there is headroom. It
      // starts mid-range and steps, so the extremes mean "sustained", not "one
      // good frame".
      onChange={({ factor }) => {
        setDpr(1 + factor * (max - 1));
        if (factor === 1) {
          headroomStreak.current += 1;
          if (headroomStreak.current >= HEADROOM_STREAK) onHeadroom();
        } else {
          headroomStreak.current = 0;
        }
        // Drop immediately on regression; recovery has to be earned back over
        // the full streak above.
        if (factor === 0) onStrain();
      }}
      onFallback={onStrain}
    />
  );
}

export default function CosmosScene({ quality, onContextLost }: CosmosSceneProps) {
  const pointer = useRef({ x: 0, y: 0 });
  const setSceneReady = useCosmos((state) => state.setSceneReady);
  const cleanupContextRef = useRef<(() => void) | null>(null);

  // Off until the GPU has earned it. Measured on a desktop that classes as
  // `high`: 15fps with this stack on, 55fps with it off, on a scene that is
  // only 29 draw calls and 22k triangles. Starting it on meant every visitor
  // whose GPU cannot afford it paid full price until the monitor gave up,
  // which is exactly the stutter this was supposed to prevent.
  const [postFx, setPostFx] = useState(false);

  // Once dropped it stays dropped. Performance recovers *because* the pass is
  // off, so an unlatched rule would read that recovery as headroom and switch
  // it straight back on.
  const banned = useRef(false);

  const tryPostFx = useCallback(() => {
    if (!banned.current) setPostFx(true);
  }, []);

  const dropPostFx = useCallback(() => {
    banned.current = true;
    setPostFx(false);
  }, []);

  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    // Tracked on the window rather than through r3f's pointer events because
    // the canvas is `pointer-events: none` — the DOM content above it needs
    // every click and scroll.
    const onMove = (event: PointerEvent) => {
      pointer.current.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = -((event.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  useEffect(() => {
    return () => {
      cleanupContextRef.current?.();
      cleanupContextRef.current = null;
      setSceneReady(false);
    };
  }, [setSceneReady]);

  const [star, ...planets] = sections;

  return (
    <Canvas
      // Capped rather than uncapped: at native DPR on a 3x phone screen the
      // bloom pass alone costs more than the rest of the frame. AdaptiveResolution
      // moves the live value around inside this range.
      dpr={[1, MAX_DPR[quality]]}
      // Never MSAA the default framebuffer. At high quality the composer owns
      // antialiasing on its own render target, so this would be a second,
      // discarded multisample resolve; at low quality it is not worth the
      // bandwidth on the devices that get there.
      gl={{ antialias: false, powerPreference: 'high-performance' }}
      camera={{ position: [0, 4, 24], fov: 52, near: 0.1, far: 500 }}
      onCreated={({ gl }) => {
        const canvas = gl.domElement;
        const handleLost = (event: Event) => {
          event.preventDefault();
          setSceneReady(false);
          onContextLost?.();
        };
        canvas.addEventListener('webglcontextlost', handleLost, false);
        cleanupContextRef.current = () => {
          canvas.removeEventListener('webglcontextlost', handleLost, false);
        };
        setSceneReady(true);
      }}
    >
      <color attach="background" args={['#04060f']} />
      <fog attach="fog" args={['#04060f', 60, 220]} />

      <ambientLight intensity={0.18} />

      <Stars
        radius={180}
        depth={70}
        count={quality === 'high' ? 6500 : 2200}
        factor={4.2}
        saturation={0}
        fade
        speed={0.4}
      />
      <Nebula />

      <Star body={star.body} />
      {planets.map((section, i) => (
        <Planet key={section.id} body={section.body} index={i + 1} />
      ))}

      <CameraRig pointer={pointer} />

      {postFx && (
        // multisampling defaults to 8 in this library, which on a fill-rate
        // bound scene is the single most expensive setting in the whole app.
        // 2 keeps edges acceptable at a quarter of the sample cost.
        <EffectComposer multisampling={2}>
          <Bloom
            intensity={1.15}
            // Only the star, atmospheres and additive rings clear this, so
            // planet surfaces stay crisp instead of washing out.
            luminanceThreshold={0.28}
            luminanceSmoothing={0.35}
            mipmapBlur
            // The pass output is a wide blur, so halving its resolution is
            // free visually and quarters the fragments it touches.
            resolutionScale={0.5}
          />
          <Vignette offset={0.28} darkness={0.62} />
        </EffectComposer>
      )}

      {quality === 'high' && settled && (
        <AdaptiveQuality
          max={MAX_DPR.high}
          onHeadroom={tryPostFx}
          onStrain={dropPostFx}
        />
      )}
    </Canvas>
  );
}
