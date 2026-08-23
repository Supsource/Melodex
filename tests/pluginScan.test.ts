import { describe, expect, it } from 'vitest';

import { classifyPlugin } from '../src/common/pluginScan';

describe('pluginScan', () => {
  it('classifies instruments vs effects from names', () => {
    expect(classifyPlugin('Dexed.vst3').isInstrument).toBe(true);
    expect(classifyPlugin('ValhallaVintageVerb.vst3').isInstrument).toBe(false);
    expect(classifyPlugin('Surge Synth').category).toBe('Instrument');
  });
});
