package analytics

import (
	"regexp"
	"strings"
	"unicode/utf8"
)

const excerptRunes = 500

var (
	emailPattern  = regexp.MustCompile(`(?i)[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}`)
	bearerPattern = regexp.MustCompile(`(?i)bearer\s+\S+`)
	secretPattern = regexp.MustCompile(`(?i)(api[_-]?key|token|password)\s*[:=]\s*\S+`)
)

// Excerpt keeps a short action description for the admin timeline.
// Emails, bearer tokens, and credential-shaped fragments are removed.
func Excerpt(raw string) string {
	text := strings.TrimSpace(raw)
	if text == "" {
		return ""
	}
	text = emailPattern.ReplaceAllString(text, "[redacted]")
	text = bearerPattern.ReplaceAllString(text, "[redacted]")
	text = secretPattern.ReplaceAllString(text, "[redacted]")
	text = strings.Join(strings.Fields(text), " ")
	if utf8.RuneCountInString(text) <= excerptRunes {
		return text
	}
	runes := []rune(text)
	return string(runes[:excerptRunes])
}
