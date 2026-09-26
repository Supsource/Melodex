package analytics

import (
	"strings"
	"testing"
)

func TestExcerptRedactsAndTruncates(t *testing.T) {
	got := Excerpt("  make a song for ada@example.com bearer sk-secret  ")
	if strings.Contains(got, "ada@example.com") || strings.Contains(got, "sk-secret") {
		t.Fatalf("excerpt leaked sensitive text: %q", got)
	}
	if !strings.Contains(got, "make a song") {
		t.Fatalf("excerpt dropped the action: %q", got)
	}
	if got != strings.TrimSpace(got) || strings.Contains(got, "  ") {
		t.Fatalf("excerpt was not normalized: %q", got)
	}

	long := strings.Repeat("a", 600)
	if len([]rune(Excerpt(long))) != 500 {
		t.Fatalf("excerpt len=%d", len([]rune(Excerpt(long))))
	}
}
