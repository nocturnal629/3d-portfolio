import { describe, expect, it } from 'vitest';
import { ENV_DECOY_PATH_LIST, RECON_PROBE_PATHS, config } from '@/proxy';

describe('proxy config.matcher', () => {
  it('stays strictly in sync with ENV_DECOY_PATH_LIST and RECON_PROBE_PATHS', () => {
    expect(config.matcher).toEqual([...ENV_DECOY_PATH_LIST, ...RECON_PROBE_PATHS]);
  });
});
