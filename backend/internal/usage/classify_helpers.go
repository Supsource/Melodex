package usage

import (
	"regexp"
	"strings"
)

func lower(s string) string {
	return strings.ToLower(strings.TrimSpace(s))
}

func contains(haystack, needle string) bool {
	return strings.Contains(haystack, needle)
}

func hasRegexp(s, pattern string) bool {
	ok, err := regexp.MatchString(pattern, s)
	return err == nil && ok
}

var newSongPhrases = []string{
	"create a new song",
	"start a new track",
	"generate a new song",
	"generate a completely new song",
	"reset project",
	"new project",
	"new beat",
	"make a new track",
	"make a new beat",
	"new arrangement",
}

func isExplicitNewSong(t string) bool {
	for _, phrase := range newSongPhrases {
		if strings.Contains(t, phrase) {
			return true
		}
	}
	return false
}

func hasModifyLanguage(t string) bool {
	return hasRegexp(t, `\b(change|make|modify|rewrite|regenerat|remove|punchier|darker|brighter|softer|energy|energetic)\b`)
}

func hasAddPartLanguage(t string) bool {
	return hasRegexp(t, `\b(add|create|generate)\b`) && hasRegexp(t, `\b(bass|drum|melod|string|piano|guitar|flute|lead)`)
}

func requestedPart(t string) string {
	switch {
	case hasRegexp(t, `\bbass`):
		return "bass"
	case hasRegexp(t, `\bdrum`) || strings.Contains(t, "percussion"):
		return "drums"
	case hasRegexp(t, `\bmelod`) || hasRegexp(t, `\blead\b`):
		return "melody"
	case strings.Contains(t, "piano") || strings.Contains(t, "keys"):
		return "piano"
	case hasRegexp(t, `\bstring`):
		return "strings"
	case strings.Contains(t, "guitar"):
		return "guitar"
	case strings.Contains(t, "flute"):
		return "flute"
	default:
		return ""
	}
}

func hasFamily(types []string, family string) bool {
	for _, tr := range types {
		if trackFamily(tr) == family {
			return true
		}
	}
	return false
}

func trackFamily(t string) string {
	switch t {
	case "kick", "snare", "hihat", "clap", "percussion", "drums":
		return "drums"
	case "bass", "sub_bass", "synth_bass":
		return "bass"
	case "lead", "synth_lead", "vocals", "flute", "bansuri":
		return "melody"
	case "piano", "electric_piano", "organ":
		return "piano"
	case "strings", "violin", "cello":
		return "strings"
	case "guitar", "acoustic_guitar", "electric_guitar":
		return "guitar"
	default:
		return t
	}
}
