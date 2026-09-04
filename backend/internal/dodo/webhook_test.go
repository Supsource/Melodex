package dodo_test

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"strconv"
	"testing"
	"time"

	"github.com/Supsource/Melodex/backend/internal/dodo"
)

func TestVerifySignature(t *testing.T) {
	raw := []byte("supersecret-webhook-key")
	secret := "whsec_" + base64.StdEncoding.EncodeToString(raw)
	id := "msg_1"
	ts := strconv.FormatInt(time.Now().Unix(), 10)
	body := []byte(`{"type":"subscription.active"}`)
	mac := hmac.New(sha256.New, raw)
	mac.Write([]byte(id + "." + ts + "." + string(body)))
	sig := "v1," + base64.StdEncoding.EncodeToString(mac.Sum(nil))
	if err := dodo.VerifySignature(secret, id, ts, sig, body); err != nil {
		t.Fatal(err)
	}
	if err := dodo.VerifySignature(secret, id, ts, "v1,aaaa", body); err == nil {
		t.Fatal("expected invalid")
	}
}
