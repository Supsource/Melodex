package httpapi

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/lestrrat-go/jwx/v3/jwa"
	"github.com/lestrrat-go/jwx/v3/jwk"
	"github.com/lestrrat-go/jwx/v3/jwt"

	"github.com/Supsource/Melodex/backend/internal/authn"
)

type httpJWKS struct {
	priv   jwk.Key
	server *httptest.Server
}

func newHTTPJWKS(t *testing.T) *httpJWKS {
	t.Helper()
	raw, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	priv, err := jwk.Import(raw)
	if err != nil {
		t.Fatal(err)
	}
	_ = priv.Set(jwk.KeyIDKey, "http-test-key")
	_ = priv.Set(jwk.AlgorithmKey, jwa.ES256())
	pub, err := priv.PublicKey()
	if err != nil {
		t.Fatal(err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/jwks.json", func(w http.ResponseWriter, r *http.Request) {
		set := jwk.NewSet()
		_ = set.AddKey(pub)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(set)
	})
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	return &httpJWKS{priv: priv, server: server}
}

func (e *httpJWKS) verifier(t *testing.T) *authn.Verifier {
	t.Helper()
	v, err := authn.NewVerifier(authn.Options{
		Issuer:     "https://example.supabase.co/auth/v1",
		JWKSURL:    e.server.URL + "/jwks.json",
		HTTPClient: e.server.Client(),
	})
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func (e *httpJWKS) token(t *testing.T) string {
	t.Helper()
	tok, err := jwt.NewBuilder().
		Subject("22222222-2222-2222-2222-222222222222").
		Issuer("https://example.supabase.co/auth/v1").
		Audience([]string{"authenticated"}).
		Expiration(time.Now().Add(time.Hour)).
		Claim("email", "me@example.com").
		Build()
	if err != nil {
		t.Fatal(err)
	}
	signed, err := jwt.Sign(tok, jwt.WithKey(jwa.ES256(), e.priv))
	if err != nil {
		t.Fatal(err)
	}
	return string(signed)
}
