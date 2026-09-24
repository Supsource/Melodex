package lyria

import "context"

const (
	// DefaultModel is the OpenRouter model id for Google Lyria 3 Pro.
	DefaultModel  = "google/lyria-3-pro-preview"
	maxAudioBytes = 30 << 20
)

// GenerateResult is decoded audio from a Lyria provider.
// Callers must not forward provider URLs or credentials.
type GenerateResult struct {
	Audio    []byte
	MimeType string
	TaskID   string
}

// LyriaProvider generates instrument audio from a text prompt.
// generate_instrument depends on this interface, not on a specific vendor.
type LyriaProvider interface {
	Generate(ctx context.Context, prompt string) (GenerateResult, error)
}
