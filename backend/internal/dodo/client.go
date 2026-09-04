package dodo

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

type Client struct {
	APIKey       string
	BaseURL      string
	HTTP         *http.Client
	ReturnURL    string
	PortalReturn string
}

func New(apiKey, environment, siteURL string) *Client {
	base := "https://test.dodopayments.com"
	if environment == "live_mode" || environment == "live" {
		base = "https://live.dodopayments.com"
	}
	siteURL = strings.TrimRight(siteURL, "/")
	return &Client{
		APIKey:       apiKey,
		BaseURL:      base,
		HTTP:         &http.Client{Timeout: 20 * time.Second},
		ReturnURL:    siteURL + "/app/pricing?checkout=return",
		PortalReturn: siteURL + "/app/account",
	}
}

func (c *Client) CreateCustomer(ctx context.Context, email, name, userID string) (string, error) {
	body := map[string]any{
		"email": email,
		"name":  name,
		"metadata": map[string]string{
			"melodex_user_id": userID,
		},
	}
	var out struct {
		CustomerID string `json:"customer_id"`
	}
	if err := c.post(ctx, "/customers", body, &out); err != nil {
		return "", err
	}
	if out.CustomerID == "" {
		return "", fmt.Errorf("dodo customer_id missing")
	}
	return out.CustomerID, nil
}

func (c *Client) CreateCheckout(ctx context.Context, productID, customerID, userID, planID string) (string, error) {
	body := map[string]any{
		"product_cart": []map[string]any{{"product_id": productID, "quantity": 1}},
		"customer":     map[string]string{"customer_id": customerID},
		"return_url":   c.ReturnURL,
		"metadata": map[string]string{
			"melodex_user_id": userID,
			"plan_id":         planID,
		},
	}
	var out struct {
		CheckoutURL string `json:"checkout_url"`
	}
	if err := c.post(ctx, "/checkouts", body, &out); err != nil {
		return "", err
	}
	if out.CheckoutURL == "" {
		return "", fmt.Errorf("dodo checkout_url missing")
	}
	return out.CheckoutURL, nil
}

func (c *Client) CreatePortal(ctx context.Context, customerID string) (string, error) {
	body := map[string]any{"return_url": c.PortalReturn}
	var out struct {
		Link string `json:"link"`
	}
	path := "/customers/" + customerID + "/customer-portal/session"
	if err := c.post(ctx, path, body, &out); err != nil {
		return "", err
	}
	if out.Link == "" {
		return "", fmt.Errorf("dodo portal link missing")
	}
	return out.Link, nil
}

func (c *Client) post(ctx context.Context, path string, body any, dest any) error {
	raw, err := json.Marshal(body)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL+path, bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("content-type", "application/json")
	req.Header.Set("authorization", "Bearer "+c.APIKey)
	res, err := c.HTTP.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	respBody, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if res.StatusCode >= 300 {
		return fmt.Errorf("dodo http %d", res.StatusCode)
	}
	if dest == nil {
		return nil
	}
	return json.Unmarshal(respBody, dest)
}
