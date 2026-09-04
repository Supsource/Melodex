package dodo

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"
)

func VerifySignature(secret, webhookID, timestamp, signatureHeader string, body []byte) error {
	if secret == "" || webhookID == "" || timestamp == "" || signatureHeader == "" {
		return fmt.Errorf("missing webhook signature headers")
	}
	ts, err := strconv.ParseInt(timestamp, 10, 64)
	if err != nil {
		return fmt.Errorf("invalid webhook timestamp")
	}
	now := time.Now().Unix()
	if ts < now-300 || ts > now+300 {
		return fmt.Errorf("webhook timestamp skew")
	}
	key, err := decodeWebhookSecret(secret)
	if err != nil {
		return err
	}
	mac := hmac.New(sha256.New, key)
	_, _ = mac.Write([]byte(webhookID + "." + timestamp + "." + string(body)))
	expected := "v1," + base64.StdEncoding.EncodeToString(mac.Sum(nil))
	for _, part := range strings.Split(signatureHeader, " ") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		if hmac.Equal([]byte(part), []byte(expected)) {
			return nil
		}
		// Some senders omit the v1, prefix on individual signatures.
		if hmac.Equal([]byte("v1,"+part), []byte(expected)) {
			return nil
		}
	}
	return fmt.Errorf("invalid webhook signature")
}

func decodeWebhookSecret(secret string) ([]byte, error) {
	secret = strings.TrimSpace(secret)
	secret = strings.TrimPrefix(secret, "whsec_")
	if decoded, err := base64.StdEncoding.DecodeString(secret); err == nil && len(decoded) > 0 {
		return decoded, nil
	}
	return []byte(secret), nil
}

type Envelope struct {
	Type string          `json:"type"`
	Data json.RawMessage `json:"data"`
}

type SubscriptionData struct {
	SubscriptionID          string            `json:"subscription_id"`
	ProductID               string            `json:"product_id"`
	Status                  string            `json:"status"`
	CancelAtNextBillingDate bool              `json:"cancel_at_next_billing_date"`
	NextBillingDate         string            `json:"next_billing_date"`
	PreviousBillingDate     string            `json:"previous_billing_date"`
	Metadata                map[string]string `json:"metadata"`
	Customer                struct {
		CustomerID string `json:"customer_id"`
	} `json:"customer"`
}

var subscriptionEvents = map[string]struct{}{
	"subscription.active":       {},
	"subscription.renewed":      {},
	"subscription.plan_changed": {},
	"subscription.on_hold":      {},
	"subscription.paused":       {},
	"subscription.unpaused":     {},
	"subscription.cancelled":    {},
	"subscription.expired":      {},
	"subscription.failed":       {},
	"subscription.updated":      {},
}

func IsSubscriptionEvent(t string) bool {
	_, ok := subscriptionEvents[t]
	return ok
}

func ParseTime(raw string) *time.Time {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil
	}
	for _, layout := range []string{time.RFC3339, time.RFC3339Nano, "2006-01-02T15:04:05"} {
		if t, err := time.Parse(layout, raw); err == nil {
			return &t
		}
	}
	return nil
}
