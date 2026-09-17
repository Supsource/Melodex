package mirelo

import "time"

// Bound from https://api.mirelo.ai/openapi.yaml (OpenAPI 3.0.3, info.version 2.0.0).
// SHA-256: 2d6fe90ea16980b8fcb35fa8776b319120a3151e6a15f53d8cfc8cc9aed18417
// Fetched 2026-09-17. Do not add request/response fields that are absent from that document.

const (
	DefaultBaseURL                 = "https://api.mirelo.ai"
	DefaultMaxTranscriptionSeconds = 60
	DefaultPollInterval            = 1500 * time.Millisecond
	DefaultPollTimeout             = 5 * time.Minute
	PreflightDurationMSMin         = 1
	PreflightDurationMSMax         = 900000
	maxAudioBytes                  = 20 << 20
)

const (
	PathAssets    = "/v2/assets"
	PathPreflight = "/v2/audio-to-midi/v1.0/preflight"
	PathJobs      = "/v2/audio-to-midi/v1.0/jobs"
)

const (
	SkipCap       = "cap"
	SkipPreflight = "preflight"
	SkipTimeout   = "timeout"
	SkipUpstream  = "upstream"
	SkipInvalid   = "invalid"
	SkipEmpty     = "empty"
)

const (
	jobStatusProcessing = "processing"
	jobStatusSucceeded  = "succeeded"
	jobStatusErrored    = "errored"
)

const (
	timingPerformance = "performance"
	timingQuantized   = "quantized"
	tempoModeFixed    = "fixed"
	sourceTypeAsset   = "asset"
	billingUnmetered  = "unmetered"
	provisioningReady = "ready"
)

// Documented AudioToMidiRequest.instruments enum.
var documentedInstruments = map[string]struct{}{
	"acoustic_piano": {}, "electric_piano": {}, "chromatic_percussion": {}, "organ": {},
	"acoustic_guitar": {}, "clean_electric_guitar": {}, "distorted_electric_guitar": {},
	"acoustic_bass": {}, "electric_bass": {}, "violin": {}, "viola": {}, "cello": {},
	"contrabass": {}, "orchestral_harp": {}, "timpani": {}, "string_ensemble": {},
	"synth_strings": {}, "voice": {}, "orchestra_hit": {}, "trumpet": {}, "trombone": {},
	"tuba": {}, "french_horn": {}, "brass_section": {}, "soprano_and_alto_sax": {},
	"tenor_sax": {}, "baritone_sax": {}, "oboe": {}, "english_horn": {}, "bassoon": {},
	"clarinet": {}, "flutes": {}, "synth_lead": {}, "synth_pad": {}, "drums": {},
}

func IsDocumentedInstrument(name string) bool {
	_, ok := documentedInstruments[name]
	return ok
}
