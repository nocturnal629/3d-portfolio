import { ImageResponse } from 'next/og';
import { profile } from '@/data/profile';

export const alt = `${profile.name} — ${profile.role}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const STARS = [
  { x: 110, y: 90, s: 3, o: 0.8 },
  { x: 240, y: 180, s: 2, o: 0.5 },
  { x: 390, y: 70, s: 2, o: 0.7 },
  { x: 520, y: 140, s: 4, o: 0.9 },
  { x: 690, y: 80, s: 2, o: 0.6 },
  { x: 840, y: 160, s: 3, o: 0.8 },
  { x: 990, y: 95, s: 2, o: 0.5 },
  { x: 1110, y: 210, s: 3, o: 0.75 },
  { x: 160, y: 460, s: 2, o: 0.6 },
  { x: 320, y: 540, s: 3, o: 0.7 },
  { x: 610, y: 520, s: 2, o: 0.5 },
  { x: 920, y: 500, s: 3, o: 0.85 },
  { x: 1080, y: 440, s: 2, o: 0.6 },
];

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          backgroundColor: '#04060f',
          backgroundImage:
            'radial-gradient(circle at 22% 24%, rgba(127, 231, 255, 0.16), transparent 45%), radial-gradient(circle at 82% 76%, rgba(255, 179, 71, 0.14), transparent 48%), radial-gradient(circle at 60% 30%, rgba(94, 234, 212, 0.08), transparent 50%)',
          color: '#f1f5f9',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          position: 'relative',
        }}
      >
        {STARS.map((star, idx) => (
          <div
            key={idx}
            style={{
              position: 'absolute',
              left: star.x,
              top: star.y,
              width: star.s,
              height: star.s,
              borderRadius: '9999px',
              backgroundColor: '#e2e8f0',
              opacity: star.o,
            }}
          />
        ))}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 20,
            letterSpacing: '0.22em',
            textTransform: 'uppercase',
            color: '#7fe7ff',
          }}
        >
          <span>{profile.callsign} · SOLAR TELEMETRY</span>
          <span style={{ color: '#94a3b8' }}>www.aldrian-a.dev</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div
            style={{
              fontSize: 78,
              fontWeight: 700,
              letterSpacing: '-0.03em',
              lineHeight: 1.05,
              color: '#f8fafc',
            }}
          >
            {profile.name}
          </div>
          <div
            style={{
              fontSize: 34,
              fontWeight: 500,
              color: '#ffb347',
            }}
          >
            {profile.role}
          </div>
          <div
            style={{
              fontSize: 24,
              lineHeight: 1.4,
              color: '#94a3b8',
              maxWidth: 880,
            }}
          >
            3D space-themed portfolio — scroll through the system or ask NOVA, the onboard AI.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            fontSize: 18,
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
            color: '#cbd5e1',
          }}
        >
          <span>Python</span>
          <span style={{ color: '#475569' }}>·</span>
          <span>FastAPI</span>
          <span style={{ color: '#475569' }}>·</span>
          <span>AWS</span>
          <span style={{ color: '#475569' }}>·</span>
          <span>TypeScript</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
