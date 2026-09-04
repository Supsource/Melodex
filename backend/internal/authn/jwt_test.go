package authn_test

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/lestrrat-go/jwx/v3/jwa"
	"github.com/lestrrat-go/jwx/v3/jwk"
	"github.com/lestrrat-go/jwx/v3/jwt"

	"github.com/Supsource/Melodex/backend/internal/authn"
)

const (
	testIssuer = "https://example.supabase.co/auth/v1"
	testSub    = "11111111-1111-1111-1111-111111111111"
	testEmail  = "user@example.com"
)

type jwksEnv struct {
	priv     jwk.Key
	pub      jwk.Key
	kid      string
	hits     atomic.Int32
	serveKid atomic.Bool
	server   *httptest.Server
}

func newJWKSEnv(t *testing.T) *jwksEnv {
	t.Helper()
	raw, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	priv, err := jwk.Import(raw)
	if err != nil {
		t.Fatal(err)
	}
	if err := priv.Set(jwk.KeyIDKey, "test-key"); err != nil {
		t.Fatal(err)
	}
	if err := priv.Set(jwk.AlgorithmKey, jwa.ES256()); err != nil {
		t.Fatal(err)
	}
	pub, err := priv.PublicKey()
	if err != nil {
		t.Fatal(err)
	}

	env := &jwksEnv{priv: priv, pub: pub, kid: "test-key"}
	env.serveKid.Store(true)

	mux := http.NewServeMux()
	mux.HandleFunc("/auth/v1/.well-known/jwks.json", func(w http.ResponseWriter, r *http.Request) {
		env.hits.Add(1)
		set := jwk.NewSet()
		if env.serveKid.Load() {
			if err := set.AddKey(pub); err != nil {
				http.Error(w, err.Error(), 500)
				return
			}
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(set)
	})
	env.server = httptest.NewServer(mux)
	t.Cleanup(env.server.Close)
	return env
}

func (e *jwksEnv) verifier(t *testing.T) *authn.Verifier {
	t.Helper()
	v, err := authn.NewVerifier(authn.Options{
		Issuer:     testIssuer,
		JWKSURL:    e.server.URL + "/auth/v1/.well-known/jwks.json",
		HTTPClient: e.server.Client(),
	})
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func (e *jwksEnv) token(t *testing.T, mutate func(jwt.Token)) string {
	t.Helper()
	tok, err := jwt.NewBuilder().
		Subject(testSub).
		Issuer(testIssuer).
		Audience([]string{"authenticated"}).
		Expiration(time.Now().Add(time.Hour)).
		Claim("email", testEmail).
		Build()
	if err != nil {
		t.Fatal(err)
	}
	if mutate != nil {
		mutate(tok)
	}
	signed, err := jwt.Sign(tok, jwt.WithKey(jwa.ES256(), e.priv))
	if err != nil {
		t.Fatal(err)
	}
	return string(signed)
}

func TestVerifyValidToken(t *testing.T) {
	env := newJWKSEnv(t)
	v := env.verifier(t)
	user, err := v.Verify(context.Background(), env.token(t, nil))
	if err != nil {
		t.Fatal(err)
	}
	if user.ID != testSub || user.Email != testEmail {
		t.Fatalf("user=%+v", user)
	}
}

func TestVerifyExpired(t *testing.T) {
	env := newJWKSEnv(t)
	v := env.verifier(t)
	tok := env.token(t, func(tok jwt.Token) {
		_ = tok.Set(jwt.ExpirationKey, time.Now().Add(-time.Hour))
		_ = tok.Set(jwt.IssuedAtKey, time.Now().Add(-2*time.Hour))
	})
	if _, err := v.Verify(context.Background(), tok); err == nil {
		t.Fatal("expected expired token to fail")
	}
}

func TestVerifyWrongIssuer(t *testing.T) {
	env := newJWKSEnv(t)
	v := env.verifier(t)
	tok := env.token(t, func(tok jwt.Token) {
		_ = tok.Set(jwt.IssuerKey, "https://other.example/auth/v1")
	})
	if _, err := v.Verify(context.Background(), tok); err == nil {
		t.Fatal("expected issuer failure")
	}
}

func TestVerifyWrongAudience(t *testing.T) {
	env := newJWKSEnv(t)
	v := env.verifier(t)
	tok := env.token(t, func(tok jwt.Token) {
		_ = tok.Set(jwt.AudienceKey, []string{"not-authenticated"})
	})
	if _, err := v.Verify(context.Background(), tok); err == nil {
		t.Fatal("expected audience failure")
	}
}

func TestVerifyGarbage(t *testing.T) {
	env := newJWKSEnv(t)
	v := env.verifier(t)
	if _, err := v.Verify(context.Background(), "not-a-jwt"); err == nil {
		t.Fatal("expected garbage failure")
	}
}

func TestVerifyMissingSub(t *testing.T) {
	env := newJWKSEnv(t)
	v := env.verifier(t)
	tok := env.token(t, func(tok jwt.Token) {
		_ = tok.Remove(jwt.SubjectKey)
	})
	if _, err := v.Verify(context.Background(), tok); err == nil {
		t.Fatal("expected missing sub failure")
	}
}

func TestVerifyUnknownKidRefreshesJWKS(t *testing.T) {
	env := newJWKSEnv(t)
	v := env.verifier(t)

	env.serveKid.Store(false)
	tok := env.token(t, nil)
	if _, err := v.Verify(context.Background(), tok); err == nil {
		t.Fatal("expected failure while JWKS empty")
	}
	if env.hits.Load() < 1 {
		t.Fatal("expected JWKS fetch")
	}

	env.serveKid.Store(true)
	user, err := v.Verify(context.Background(), tok)
	if err != nil {
		t.Fatal(err)
	}
	if user.ID != testSub {
		t.Fatalf("id=%s", user.ID)
	}
	if env.hits.Load() < 2 {
		t.Fatalf("expected JWKS refresh, hits=%d", env.hits.Load())
	}
}

func TestVerifyMissingEmailOK(t *testing.T) {
	env := newJWKSEnv(t)
	v := env.verifier(t)
	tok := env.token(t, func(tok jwt.Token) {
		_ = tok.Remove("email")
	})
	user, err := v.Verify(context.Background(), tok)
	if err != nil {
		t.Fatal(err)
	}
	if user.Email != "" {
		t.Fatalf("email=%q", user.Email)
	}
}

func TestVerifyDoesNotTrustUnverifiedPayload(t *testing.T) {
	env := newJWKSEnv(t)
	other, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	priv, err := jwk.Import(other)
	if err != nil {
		t.Fatal(err)
	}
	_ = priv.Set(jwk.KeyIDKey, "test-key")
	_ = priv.Set(jwk.AlgorithmKey, jwa.ES256())

	tok, err := jwt.NewBuilder().
		Subject("attacker").
		Issuer(testIssuer).
		Audience([]string{"authenticated"}).
		Expiration(time.Now().Add(time.Hour)).
		Claim("email", "evil@example.com").
		Build()
	if err != nil {
		t.Fatal(err)
	}
	signed, err := jwt.Sign(tok, jwt.WithKey(jwa.ES256(), priv))
	if err != nil {
		t.Fatal(err)
	}

	v := env.verifier(t)
	if _, err := v.Verify(context.Background(), string(signed)); err == nil {
		t.Fatal("unsigned/wrong-key token must not authenticate")
	}
}
