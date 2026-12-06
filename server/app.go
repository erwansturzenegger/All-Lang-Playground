package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"strconv"
	"sync"

	"github.com/gorilla/websocket"
)

type Config struct {
	Addr            string
	Password        string
	Secret          []byte
	Domain          string
	Workspace       string
	PluginsDir      string
	StateDir        string
	PluginRegistry  string
	RegistryPubKey  string
	PreferBuild     bool
	CoreContainer   string
	WorkspaceVolume string
	CacheVolume     string
	IdleStopMin     int
	StaticDir       string
	Port            int // numeric port extracted from Addr (excluded from the proxy)
}

// App is the shared global state. Each component adds its fields in its own file
// through package variables or dedicated structs attached here.
type App struct {
	Cfg Config

	mu sync.Mutex
	rt *runtimeState // defined in runtime.go
	pm *pluginMgr    // defined in plugins.go
}

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func loadConfig() Config {
	c := Config{
		Addr:            env("PG_ADDR", ":7000"),
		Password:        os.Getenv("PG_PASSWORD"),
		Domain:          os.Getenv("PG_DOMAIN"),
		Workspace:       env("PG_WORKSPACE", "/workspace"),
		PluginsDir:      env("PG_PLUGINS_DIR", "/app/plugins"),
		StateDir:        env("PG_STATE_DIR", "/cache/.alllang"),
		PluginRegistry:  env("PG_PLUGIN_REGISTRY", defaultRegistryURL),
		RegistryPubKey:  env("PG_REGISTRY_PUBKEY", registryPubKey),
		PreferBuild:     os.Getenv("PG_PREFER_BUILD") == "1",
		CoreContainer:   env("PG_CORE_CONTAINER", "pg-core"),
		WorkspaceVolume: env("PG_WORKSPACE_VOLUME", "alllang-workspace"),
		CacheVolume:     env("PG_CACHE_VOLUME", "alllang-cache"),
		StaticDir:       os.Getenv("PG_STATIC_DIR"),
	}
	c.IdleStopMin, _ = strconv.Atoi(env("PG_IDLE_STOP_MIN", "10"))
	if s := os.Getenv("PG_SECRET"); s != "" {
		c.Secret = []byte(s)
	} else {
		b := make([]byte, 32)
		rand.Read(b)
		c.Secret = []byte(hex.EncodeToString(b))
	}
	if i := lastIndexByte(c.Addr, ':'); i >= 0 {
		c.Port, _ = strconv.Atoi(c.Addr[i+1:])
	}
	if err := checkPassword(c.Password, os.Getenv("PG_INSECURE") == "1"); err != nil {
		log.Fatalf("FATAL: %v", err)
	}
	return c
}

// checkPassword rejects empty/weak passwords unless PG_INSECURE=1 (then WARN).
func checkPassword(pw string, insecure bool) error {
	var problem string
	switch {
	case pw == "":
		problem = "PG_PASSWORD is empty (no authentication)"
	case pw == "change-me":
		problem = "PG_PASSWORD is the example value \"change-me\""
	case len(pw) < 8:
		problem = "PG_PASSWORD is too short (minimum 8 characters)"
	default:
		return nil
	}
	if insecure {
		log.Printf("WARN: %s - allowed because PG_INSECURE=1", problem)
		return nil
	}
	return fmt.Errorf("%s; set a password of at least 8 characters, or PG_INSECURE=1 (local dev only)", problem)
}

func lastIndexByte(s string, b byte) int {
	for i := len(s) - 1; i >= 0; i-- {
		if s[i] == b {
			return i
		}
	}
	return -1
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func readJSON(r *http.Request, v any) error {
	defer r.Body.Close()
	return json.NewDecoder(http.MaxBytesReader(nil, r.Body, 1<<20)).Decode(v)
}

func httpError(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]string{"error": msg})
}

var upgrader = websocket.Upgrader{
	ReadBufferSize:  32 << 10,
	WriteBufferSize: 32 << 10,
	// The auth cookie already protects; we still check origin = host.
	CheckOrigin: func(r *http.Request) bool {
		o := r.Header.Get("Origin")
		if o == "" {
			return true
		}
		return o == "http://"+r.Host || o == "https://"+r.Host
	},
}
