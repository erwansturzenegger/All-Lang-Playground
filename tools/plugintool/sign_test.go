package main

import (
	"crypto/ed25519"
	"encoding/base64"
	"os"
	"path/filepath"
	"testing"
)

func TestSignVerify(t *testing.T) {
	seed := make([]byte, 32)
	for i := range seed {
		seed[i] = byte(i)
	}
	key, err := parseSigningKey(base64.StdEncoding.EncodeToString(seed))
	if err != nil {
		t.Fatal(err)
	}
	data := []byte(`{"schema":1}`)
	sig := SignBytes(key, data)
	if err := VerifyBytes(PublicKeyB64(key), data, sig); err != nil {
		t.Fatal(err)
	}
	if err := VerifyBytes(PublicKeyB64(key), append(data, ' '), sig); err == nil {
		t.Fatal("tampered data must fail")
	}
	// 64-byte private key form
	k2, err := parseSigningKey(base64.StdEncoding.EncodeToString(key))
	if err != nil || !key.Equal(k2) {
		t.Fatal("64-byte key form")
	}
	for _, bad := range []string{"!!!", base64.StdEncoding.EncodeToString([]byte("short"))} {
		if _, err := parseSigningKey(bad); err == nil {
			t.Fatalf("%q must be rejected", bad)
		}
	}
	if err := VerifyBytes("AAAA", data, sig); err == nil {
		t.Fatal("bad public key must fail")
	}
	_ = ed25519.SeedSize
}

func TestSignSkipsWithoutKey(t *testing.T) {
	t.Setenv("REGISTRY_SIGNING_KEY", "")
	dir := t.TempDir()
	in := filepath.Join(dir, "index.json")
	os.WriteFile(in, []byte("{}"), 0o644)
	if err := cmdSign([]string{"--in", in}); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(in + ".sig"); err == nil {
		t.Fatal("no signature must be written without a key")
	}
}

func TestSignCommandRoundTrip(t *testing.T) {
	seed := base64.StdEncoding.EncodeToString(make([]byte, 32))
	t.Setenv("REGISTRY_SIGNING_KEY", seed)
	dir := t.TempDir()
	in := filepath.Join(dir, "index.json")
	os.WriteFile(in, []byte(`{"a":1}`), 0o644)
	if err := cmdSign([]string{"--in", in}); err != nil {
		t.Fatal(err)
	}
	key, _ := parseSigningKey(seed)
	if err := cmdVerify([]string{"--in", in, "--pubkey", PublicKeyB64(key)}); err != nil {
		t.Fatal(err)
	}
	os.WriteFile(in, []byte(`{"a":2}`), 0o644)
	if err := cmdVerify([]string{"--in", in, "--pubkey", PublicKeyB64(key)}); err == nil {
		t.Fatal("modified file must fail verification")
	}
}
