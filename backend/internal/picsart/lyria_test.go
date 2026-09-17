package picsart

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestParseEnvelopeSubmit(t *testing.T) {
	raw := []byte(`{"status":"success","response":{"id":"task_abc123"}}`)
	id, status, result, err := ParseEnvelope(raw)
	if err != nil {
		t.Fatal(err)
	}
	if id != "task_abc123" {
		t.Fatalf("id=%q", id)
	}
	if status != "ACCEPTED" {
		t.Fatalf("status=%q", status)
	}
	if len(result) != 0 && string(result) != "null" {
		t.Fatalf("result=%s", result)
	}
}

func TestParseEnvelopeCompletedPrefersResultURL(t *testing.T) {
	raw := []byte(`{
	  "status": "success",
	  "response": {
	    "id": "task_abc123",
	    "status": "COMPLETED",
	    "result": {
	      "url": "https://cdn.picsart.com/from-url.mp3",
	      "items": [{"url": "https://cdn.picsart.com/from-item.mp3"}],
	      "model": "lyria-3.5"
	    },
	    "usage": {"credits": 3}
	  }
	}`)
	id, status, result, err := ParseEnvelope(raw)
	if err != nil {
		t.Fatal(err)
	}
	if id != "task_abc123" || status != "COMPLETED" {
		t.Fatalf("id=%q status=%q", id, status)
	}
	url, mime := AudioURLFromResult(result)
	if url != "https://cdn.picsart.com/from-url.mp3" {
		t.Fatalf("url=%q", url)
	}
	if mime != "" {
		t.Fatalf("mime=%q", mime)
	}
}

func TestAudioURLFromItemsWhenTopURLMissing(t *testing.T) {
	result := json.RawMessage(`{"items":[{"url":"https://cdn.picsart.com/item-only.mp3"}],"model":"lyria-3.5"}`)
	url, _ := AudioURLFromResult(result)
	if url != "https://cdn.picsart.com/item-only.mp3" {
		t.Fatalf("url=%q", url)
	}
}

func TestAudioURLFromVendorMimeShape(t *testing.T) {
	result := json.RawMessage(`{"url":"https://cdn.picsart.com/song.mp3","mimeType":"audio/mpeg","lyrics":"x"}`)
	url, mime := AudioURLFromResult(result)
	if url != "https://cdn.picsart.com/song.mp3" || mime != "audio/mpeg" {
		t.Fatalf("url=%q mime=%q", url, mime)
	}
}

func TestParseEnvelopeDoesNotTreatSDKGenerateShapeAsEnvelope(t *testing.T) {
	raw := []byte(`{"items":[{"url":"https://cdn.picsart.com/sdk.mp3"}],"model":"lyria-3.5"}`)
	_, _, _, err := ParseEnvelope(raw)
	if err == nil {
		t.Fatal("expected error for SDK generate() shape")
	}
	if !strings.Contains(err.Error(), "missing response") {
		t.Fatalf("err=%v", err)
	}
}

func TestParseEnvelopeFailed(t *testing.T) {
	raw := []byte(`{"status":"success","response":{"id":"task_x","status":"FAILED"}}`)
	id, status, _, err := ParseEnvelope(raw)
	if err != nil {
		t.Fatal(err)
	}
	if id != "task_x" || status != "FAILED" {
		t.Fatalf("id=%q status=%q", id, status)
	}
}
