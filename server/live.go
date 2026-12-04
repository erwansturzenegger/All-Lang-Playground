package main

import (
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

const liveInterval = 1500 * time.Millisecond

type liveClient struct{ send chan []byte }

type liveHub struct {
	mu      sync.Mutex
	clients map[*liveClient]struct{}
	running bool
}

var hub = &liveHub{clients: map[*liveClient]struct{}{}}

func (a *App) livePayload() []byte {
	langs := a.listLangs()
	if langs == nil {
		langs = []LangInfo{}
	}
	sess := a.listSessions()
	if sess == nil {
		sess = []SessionInfo{}
	}
	b, _ := json.Marshal(map[string]any{
		"type":     "live",
		"stats":    a.collectStats(),
		"sessions": sess,
		"ports":    a.listPorts(),
		"langs":    langs,
	})
	return b
}

func (h *liveHub) add(a *App, c *liveClient) {
	h.mu.Lock()
	h.clients[c] = struct{}{}
	start := !h.running
	h.running = true
	h.mu.Unlock()
	if start {
		go h.loop(a)
	}
}

func (h *liveHub) remove(c *liveClient) {
	h.mu.Lock()
	delete(h.clients, c)
	h.mu.Unlock()
}

// loop : un seul ticker ; se termine dès qu'il n'y a plus de client.
func (h *liveHub) loop(a *App) {
	t := time.NewTicker(liveInterval)
	defer t.Stop()
	for range t.C {
		h.mu.Lock()
		if len(h.clients) == 0 {
			h.running = false
			h.mu.Unlock()
			return
		}
		h.mu.Unlock()
		b := a.livePayload()
		h.mu.Lock()
		for c := range h.clients {
			push(c, b)
		}
		h.mu.Unlock()
	}
}

// push dépose b ; si le client est en retard, on remplace l'ancien message.
func push(c *liveClient, b []byte) {
	for {
		select {
		case c.send <- b:
			return
		default:
			select {
			case <-c.send:
			default:
			}
		}
	}
}

func registerLive(mux *http.ServeMux, a *App) {
	mux.HandleFunc("GET /_/ws/live", func(w http.ResponseWriter, r *http.Request) {
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		c := &liveClient{send: make(chan []byte, 1)}
		hub.add(a, c)
		defer hub.remove(c)
		push(c, a.livePayload())

		conn.SetReadLimit(4096)
		conn.SetReadDeadline(time.Now().Add(60 * time.Second))
		conn.SetPongHandler(func(string) error {
			conn.SetReadDeadline(time.Now().Add(60 * time.Second))
			return nil
		})
		done := make(chan struct{})
		go func() { // lecteur : détecte la fermeture
			defer close(done)
			for {
				if _, _, err := conn.ReadMessage(); err != nil {
					return
				}
				conn.SetReadDeadline(time.Now().Add(60 * time.Second))
			}
		}()
		ping := time.NewTicker(25 * time.Second)
		defer ping.Stop()
		for {
			select {
			case <-done:
				return
			case b := <-c.send:
				conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
				if err := conn.WriteMessage(websocket.TextMessage, b); err != nil {
					return
				}
			case <-ping.C:
				conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
				if err := conn.WriteMessage(websocket.PingMessage, nil); err != nil {
					return
				}
			}
		}
	})
}
