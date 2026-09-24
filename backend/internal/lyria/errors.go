package lyria

import "fmt"

const (
	ErrKindNotConfigured = "not_configured"
	ErrKindUpstream      = "upstream"
	ErrKindMalformed     = "malformed_response"
	ErrKindMissingAudio  = "missing_audio"
	ErrKindDecode        = "audio_decode"
)

// ProviderError is a safe failure reason. Reason must not contain credentials,
// authorization headers, or the user prompt.
type ProviderError struct {
	Kind   string
	Reason string
}

func (e *ProviderError) Error() string {
	if e == nil {
		return ""
	}
	if e.Reason == "" {
		return e.Kind
	}
	return e.Kind + ": " + e.Reason
}

func providerError(kind, reason string) error {
	return &ProviderError{Kind: kind, Reason: reason}
}

// FailureReason returns a log-safe kind and reason.
func FailureReason(err error) ProviderError {
	pe := asProviderError(err)
	if pe == nil {
		return ProviderError{Kind: ErrKindUpstream, Reason: "upstream unavailable"}
	}
	return *pe
}

func asProviderError(err error) *ProviderError {
	if err == nil {
		return nil
	}
	var pe *ProviderError
	if ok := errorAs(err, &pe); ok {
		return pe
	}
	return &ProviderError{Kind: ErrKindUpstream, Reason: "upstream unavailable"}
}

func errorAs(err error, target **ProviderError) bool {
	pe, ok := err.(*ProviderError)
	if !ok || pe == nil {
		return false
	}
	*target = pe
	return true
}

func statusReason(status int) string {
	return fmt.Sprintf("upstream status %d", status)
}
