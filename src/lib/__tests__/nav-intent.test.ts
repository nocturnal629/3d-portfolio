import { describe, expect, it } from 'vitest';
import { parseReply } from '@/lib/nav-intent';

describe('parseReply', () => {
  it('extracts and strips a valid [[NAV: id]] directive', () => {
    const res = parseReply('Built Nyx and Image AI.\n[[NAV: projects]]', 'hello');
    expect(res).toEqual({
      reply: 'Built Nyx and Image AI.',
      navigate: 'projects',
    });
  });

  it('ignores home directives and falls back to keyword matching', () => {
    const res = parseReply('Welcome!\n[[NAV: home]]', 'what project did you build?');
    expect(res).toEqual({
      reply: 'Welcome!',
      navigate: 'projects',
    });
  });

  it('ignores unknown section directives', () => {
    const res = parseReply('Hello there.\n[[NAV: mars]]', 'hi');
    expect(res).toEqual({ reply: 'Hello there.' });
  });

  it('falls back to keyword matching on the user question', () => {
    expect(parseReply('AWS Certified.', 'What certifications do you have?').navigate).toBe(
      'certifications',
    );
    expect(parseReply('Worked at Accenture.', 'Where did you work?').navigate).toBe('experience');
    expect(parseReply('Reach out via Signal.', 'How can I contact you?').navigate).toBe('signal');
    expect(parseReply('Python and TypeScript.', 'What is your tech stack?').navigate).toBe('about');
  });

  it('returns no navigate for greetings with no directive', () => {
    expect(parseReply('Hello! How can I help?', 'hi')).toEqual({
      reply: 'Hello! How can I help?',
    });
  });
});
