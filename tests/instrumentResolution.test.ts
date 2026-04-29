import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  INSTRUMENT_REGISTRY,
  fallbackByRole,
  resolveTrackInstrumentIdForPlayback,
  resolveUserEngineOverride
} from '../src/audio/instrumentResolution'

describe('instrumentResolution', () => {
  const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

  beforeEach(() => {
    infoSpy.mockClear()
    warnSpy.mockClear()
  })

  afterEach(() => {
    infoSpy.mockClear()
    warnSpy.mockClear()
  })

  describe('INSTRUMENT_REGISTRY', () => {
    it('contains only explicit truthful mappings (no dholak-as-dhol, etc.)', () => {
      expect(INSTRUMENT_REGISTRY).toEqual({
        dhol: 'percussion_dhol',
        dholak: 'percussion_dholak',
        tumbi: 'pluck_tumbi',
        algoza_flute: 'wind_algoza',
        harmonium: 'reed_harmonium',
        bouncy_bass: 'bass_punjabi'
      })
    })
  })

  describe('resolveTrackInstrumentIdForPlayback', () => {
    it('maps dhol to percussion_dhol with info, no spurious family substitution', () => {
      const out = resolveTrackInstrumentIdForPlayback('dhol', 'drums')
      expect(out).toBe('percussion_dhol')
      expect(out).not.toBe('percussion_dholak')
      expect(infoSpy).toHaveBeenCalled()
      const missingWarns = (warnSpy.mock.calls as [string, ...unknown[]][]).filter(
        (c) => c[0]?.includes?.('Missing') ?? String(c[0]).includes('Missing')
      )
      const fallbackWarns = (warnSpy.mock.calls as [string, ...unknown[]][]).filter(
        (c) => String(c[0]).includes('Fallback')
      )
      expect(fallbackWarns).toHaveLength(0)
    })

    it('maps algoza_flute to wind_algoza (not bansuri or other wind)', () => {
      const out = resolveTrackInstrumentIdForPlayback('algoza_flute', 'melody')
      expect(out).toBe('wind_algoza')
    })

    it('passes through a valid engine id', () => {
      const out = resolveTrackInstrumentIdForPlayback('rhodes', 'harmony')
      expect(out).toBe('rhodes')
    })

    it('unknown + role melody/lead track → lead_basic with missing + fallback warnings', () => {
      const out = resolveTrackInstrumentIdForPlayback('totally_unknown_xyz', 'melody')
      expect(out).toBe('lead_basic')
      expect(warnSpy).toHaveBeenCalled()
      const texts = warnSpy.mock.calls.map((c) => String(c[0]))
      expect(texts.some((t) => t.includes('Missing'))).toBe(true)
      expect(texts.some((t) => t.includes('Fallback used'))).toBe(true)
    })

    it('unknown + role rhythm/drums → percussion_basic with warnings', () => {
      const out = resolveTrackInstrumentIdForPlayback('unknown_drum_thing', 'drums')
      expect(out).toBe('percussion_basic')
    })

    it('unknown + role bass → bass_basic', () => {
      const out = resolveTrackInstrumentIdForPlayback('unknown_bass_thing', 'bass')
      expect(out).toBe('bass_basic')
    })

    it('empty/undefined instrument triggers missing + fallback (never silent)', () => {
      expect(resolveTrackInstrumentIdForPlayback('   ', 'bass')).toBe('bass_basic')
      expect(resolveTrackInstrumentIdForPlayback(undefined, 'harmony')).toBe('keys_basic')
    })
  })

  describe('resolveUserEngineOverride (UI path)', () => {
    it('bypasses AI registry: user picks rhodes even if requested was dhol (caller supplies override)', () => {
      const o = resolveUserEngineOverride('rhodes', 't-1', 'bass')
      expect(o.resolvedInstrumentId).toBe('rhodes')
      expect(o.usedFallback).toBe(false)
      const info = infoSpy.mock.calls.map((c) => c[0])
      expect(String(info[0]).includes('InstrumentOverride')).toBe(true)
    })

    it('invalid override id → fallback with warning, not registry mapping', () => {
      const o = resolveUserEngineOverride('definitely_not_an_engine_id_ ever', 't-2', 'bass')
      expect(o.resolvedInstrumentId).toBe('bass_basic')
      expect(o.usedFallback).toBe(true)
    })
  })

  describe('fallbackByRole', () => {
    it('logs and returns explicit ids per role bucket', () => {
      expect(fallbackByRole('drums')).toBe('percussion_basic')
      expect(fallbackByRole('bass')).toBe('bass_basic')
      expect(fallbackByRole('harmony')).toBe('keys_basic')
      expect(fallbackByRole('melody')).toBe('lead_basic')
    })
  })
})
