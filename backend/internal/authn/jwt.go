package authn

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/lestrrat-go/jwx/v3/jwa"
	"github.com/lestrrat-go/jwx/v3/jwk"
	"github.com/lestrrat-go/jwx/v3/jws"
	"github.com/lestrrat-go/jwx/v3/jwt"
)

const (
	defaultAudience  = "authenticated"
	defaultSkew      = 30 * time.Second
	jwksFetchTimeout = 5 * time.Second
)

var (
	ErrInvalidToken = errors.New("invalid token")
)

// User is a cryptographically verified identity from a Supabase access token.
type User struct {
	ID    string
	Email string
}

// Verifier validates Supabase access tokens using JWKS (and optional HS256).
type Verifier struct {
	issuer    string
	audience  string
	jwksURL   string
	jwtSecret []byte
	client    *http.Client
	skew      time.Duration
	now       func() time.Time

	mu  sync.RWMutex
	set jwk.Set
}

// Options configures a Verifier.
type Options struct {
	Issuer     string
	JWKSURL    string
	JWTSecret  string
	HTTPClient *http.Client
	Skew       time.Duration
	Now        func() time.Time
}

// NewVerifier constructs a JWT verifier. JWKSURL is required for production use.
func NewVerifier(opts Options) (*Verifier, error) {
	issuer := strings.TrimRight(strings.TrimSpace(opts.Issuer), "/")
	jwksURL := strings.TrimSpace(opts.JWKSURL)
	if issuer == "" {
		return nil, fmt.Errorf("issuer is required")
	}
	if jwksURL == "" && strings.TrimSpace(opts.JWTSecret) == "" {
		return nil, fmt.Errorf("jwks url is required")
	}
	client := opts.HTTPClient
	if client == nil {
		client = http.DefaultClient
	}
	skew := opts.Skew
	if skew == 0 {
		skew = defaultSkew
	}
	now := opts.Now
	if now == nil {
		now = time.Now
	}
	return &Verifier{
		issuer:    issuer,
		audience:  defaultAudience,
		jwksURL:   jwksURL,
		jwtSecret: []byte(strings.TrimSpace(opts.JWTSecret)),
		client:    client,
		skew:      skew,
		now:       now,
	}, nil
}

// Verify cryptographically validates token and returns the subject and email.
func (v *Verifier) Verify(ctx context.Context, token string) (User, error) {
	token = strings.TrimSpace(token)
	if token == "" {
		return User{}, ErrInvalidToken
	}

	kid, alg, err := peekHeader(token)
	if err != nil {
		return User{}, ErrInvalidToken
	}

	if err := v.ensureSet(ctx, kid, false); err != nil && len(v.jwtSecret) == 0 {
		return User{}, ErrInvalidToken
	}

	user, err := v.verifyWithSet(ctx, token, alg)
	if err == nil {
		return user, nil
	}

	if kid != "" && v.jwksURL != "" {
		if refreshErr := v.ensureSet(ctx, kid, true); refreshErr == nil {
			if user, err = v.verifyWithSet(ctx, token, alg); err == nil {
				return user, nil
			}
		}
	}

	return User{}, ErrInvalidToken
}

func peekHeader(token string) (kid string, alg string, err error) {
	msg, err := jws.Parse([]byte(token))
	if err != nil {
		return "", "", err
	}
	sigs := msg.Signatures()
	if len(sigs) == 0 || sigs[0].ProtectedHeaders() == nil {
		return "", "", ErrInvalidToken
	}
	hdr := sigs[0].ProtectedHeaders()
	if v, ok := hdr.KeyID(); ok {
		kid = v
	}
	if v, ok := hdr.Algorithm(); ok {
		alg = v.String()
	}
	return kid, alg, nil
}

func (v *Verifier) ensureSet(ctx context.Context, kid string, force bool) error {
	if v.jwksURL == "" {
		return fmt.Errorf("jwks url is empty")
	}

	if !force {
		v.mu.RLock()
		set := v.set
		v.mu.RUnlock()
		if set != nil && (kid == "" || keyExists(set, kid)) {
			return nil
		}
	}

	return v.fetchJWKS(ctx)
}

func keyExists(set jwk.Set, kid string) bool {
	if set == nil || kid == "" {
		return false
	}
	_, found := set.LookupKeyID(kid)
	return found
}

func (v *Verifier) fetchJWKS(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, jwksFetchTimeout)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, v.jwksURL, nil)
	if err != nil {
		return err
	}
	res, err := v.client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("jwks status %d", res.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil {
		return err
	}
	set, err := jwk.Parse(body)
	if err != nil {
		return err
	}

	v.mu.Lock()
	v.set = set
	v.mu.Unlock()
	return nil
}

func (v *Verifier) verifyWithSet(ctx context.Context, token string, alg string) (User, error) {
	parseOpts := []jwt.ParseOption{
		jwt.WithValidate(true),
		jwt.WithIssuer(v.issuer),
		jwt.WithAudience(v.audience),
		jwt.WithAcceptableSkew(v.skew),
		jwt.WithClock(jwt.ClockFunc(func() time.Time { return v.now() })),
		jwt.WithContext(ctx),
	}

	if strings.EqualFold(alg, jwa.HS256().String()) && len(v.jwtSecret) > 0 {
		key, err := jwk.Import(v.jwtSecret)
		if err != nil {
			return User{}, ErrInvalidToken
		}
		_ = key.Set(jwk.AlgorithmKey, jwa.HS256())
		parseOpts = append(parseOpts, jwt.WithKey(jwa.HS256(), key))
	} else {
		v.mu.RLock()
		set := v.set
		v.mu.RUnlock()
		if set == nil {
			return User{}, ErrInvalidToken
		}
		parseOpts = append(parseOpts, jwt.WithKeySet(set, jws.WithInferAlgorithmFromKey(true)))
	}

	tok, err := jwt.Parse([]byte(token), parseOpts...)
	if err != nil {
		return User{}, ErrInvalidToken
	}

	sub, ok := tok.Subject()
	if !ok || strings.TrimSpace(sub) == "" {
		return User{}, ErrInvalidToken
	}

	var email string
	if err := tok.Get("email", &email); err != nil {
		email = ""
	}

	return User{ID: strings.TrimSpace(sub), Email: strings.TrimSpace(email)}, nil
}
