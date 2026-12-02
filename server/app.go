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
	LangsDir        string
	CoreContainer   string
	WorkspaceVolume string
	CacheVolume     string
	IdleStopMin     int
	StaticDir       string
	Port            int // port numérique extrait de Addr (exclu du proxy)
}

// App est l'état global partagé. Chaque agent ajoute ses champs dans SON fichier
// via des variables de package ou des structs dédiées accrochées ici.
type App struct {
	Cfg Config

	mu sync.Mutex
	rt *runtimeState // défini par BACKEND-RUNTIME (runtime.go)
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
		LangsDir:        env("PG_LANGS_DIR", "/app/langs"),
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

// checkPassword refuse les mots de passe vides/faibles sauf PG_INSECURE=1 (alors WARN).
func checkPassword(pw string, insecure bool) error {
	var problem string
	switch {
	case pw == "":
		problem = "PG_PASSWORD vide (aucune authentification)"
	case pw == "change-me":
		problem = "PG_PASSWORD vaut la valeur d'exemple \"change-me\""
	case len(pw) < 8:
		problem = "PG_PASSWORD trop court (minimum 8 caracteres)"
	default:
		return nil
	}
	if insecure {
		log.Printf("WARN: %s — autorise car PG_INSECURE=1", problem)
		return nil
	}
	return fmt.Errorf("%s ; definissez un mot de passe d'au moins 8 caracteres, ou PG_INSECURE=1 (dev local uniquement)", problem)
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
	// L'auth cookie protège déjà ; on vérifie quand même l'origine = host.
	CheckOrigin: func(r *http.Request) bool {
		o := r.Header.Get("Origin")
		if o == "" {
			return true
		}
		return o == "http://"+r.Host || o == "https://"+r.Host
	},
}
