// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.

// Package app is the HTTP API behind the COA Simulator: student details, machine profile and
// settings, per-lab files/observations/evidence, progress and PDF lab reports. All simulation
// (CPU, memory, caches, compiler listings) runs in the browser UI; the server stores the student's
// work in a workspace folder so that nothing is lost when the window is closed.
package app

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

type apiErr struct {
	code int
	msg  string
}

func (e apiErr) Error() string { return e.msg }
func bad(format string, a ...any) error {
	return apiErr{400, fmt.Sprintf(format, a...)}
}

// App holds the workspace state.
type App struct {
	Version string
	Edition string // "Student" or "Instructor"
	Dir     string
	Addr    string

	mu       sync.Mutex
	student  Student
	settings Settings
	labs     map[int]*LabData
	lastPing time.Time
	pinged   bool
	quit     chan struct{}
	quitOnce sync.Once
	instr    fs.FS
}

// New creates the app with its workspace folder.
func New(version, dir, edition string, instructor fs.FS) *App {
	_ = os.MkdirAll(dir, 0o755)
	a := &App{Version: version, Dir: dir, Edition: edition, labs: map[int]*LabData{}, quit: make(chan struct{}), lastPing: time.Now(), instr: instructor}
	a.loadStudent()
	a.loadSettings()
	return a
}

func (a *App) Quit() <-chan struct{} { return a.quit }

// Idle reports whether a UI has ever pinged and how long ago the last ping was.
func (a *App) Idle() (bool, time.Duration) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.pinged, time.Since(a.lastPing)
}

func decode(r *http.Request, v any) error {
	r.Body = http.MaxBytesReader(nil, r.Body, 2<<20)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil && err.Error() != "EOF" {
		return bad("invalid JSON: %v", err)
	}
	return nil
}

func (a *App) wrap(f func(r *http.Request) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		a.mu.Lock()
		v, err := f(r)
		a.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		if err != nil {
			code := 500
			if e, ok := err.(apiErr); ok {
				code = e.code
			}
			w.WriteHeader(code)
			json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
			return
		}
		json.NewEncoder(w).Encode(v)
	}
}

func (a *App) hostOK(w http.ResponseWriter, r *http.Request) bool {
	h, _, err := net.SplitHostPort(r.Host)
	if err != nil {
		h = r.Host
	}
	if h != "127.0.0.1" && h != "localhost" && h != "[::1]" && h != "::1" {
		http.Error(w, "forbidden host", http.StatusForbidden)
		return false
	}
	return true
}

func (a *App) guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !a.hostOK(w, r) {
			return
		}
		if r.Method == http.MethodPost || r.Method == http.MethodDelete {
			// a custom header forces a CORS pre-flight, which is never granted
			if r.Header.Get("X-COA") != "1" {
				http.Error(w, "missing X-COA header", http.StatusForbidden)
				return
			}
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; script-src 'self'")
		next.ServeHTTP(w, r)
	})
}

func (a *App) state() map[string]any {
	return map[string]any{"version": a.Version, "edition": a.Edition, "student": a.student, "settings": a.settings, "progress": a.progress(),
		"course": CourseCode + " " + CourseName, "term": CourseTerm, "workspace": a.Dir}
}

// Handler returns the full HTTP handler.
func (a *App) Handler(static fs.FS) http.Handler {
	mux := http.NewServeMux()
	get := func(p string, f func(r *http.Request) (any, error)) { mux.HandleFunc("GET "+p, a.wrap(f)) }
	post := func(p string, f func(r *http.Request) (any, error)) { mux.HandleFunc("POST "+p, a.wrap(f)) }
	del := func(p string, f func(r *http.Request) (any, error)) { mux.HandleFunc("DELETE "+p, a.wrap(f)) }

	get("/api/state", func(r *http.Request) (any, error) { return a.state(), nil })
	get("/api/ping", func(r *http.Request) (any, error) {
		a.lastPing, a.pinged = time.Now(), true
		return map[string]any{"ok": true}, nil
	})
	post("/api/quit", func(r *http.Request) (any, error) {
		a.quitOnce.Do(func() { close(a.quit) })
		return map[string]any{"ok": true}, nil
	})
	a.routesMeta(get, post)

	post("/api/settings", func(r *http.Request) (any, error) {
		s := defaultSettings()
		if err := decode(r, &s); err != nil {
			return nil, err
		}
		if err := validSettings(&s); err != nil {
			return nil, err
		}
		a.settings = s
		a.saveSettings()
		return s, nil
	})
	post("/api/settings/reset", func(r *http.Request) (any, error) {
		a.settings = defaultSettings()
		a.saveSettings()
		return a.settings, nil
	})

	get("/api/lab/{n}", func(r *http.Request) (any, error) {
		n, err := labNo(r.PathValue("n"))
		if err != nil {
			return nil, err
		}
		d := a.loadLab(n)
		d.Visited = now()
		return d, nil
	})
	post("/api/lab/{n}/file", func(r *http.Request) (any, error) {
		n, err := labNo(r.PathValue("n"))
		if err != nil {
			return nil, err
		}
		var q struct{ Name, Content string }
		if err := decode(r, &q); err != nil {
			return nil, err
		}
		if !fileRe.MatchString(q.Name) {
			return nil, bad("Invalid file name (letters, digits, . _ - ; up to 64 characters).")
		}
		if len(q.Content) > maxFile {
			return nil, bad("File is larger than %d KB.", maxFile>>10)
		}
		d := a.loadLab(n)
		if _, ok := d.Files[q.Name]; !ok && len(d.Files) >= maxFiles {
			return nil, bad("Too many files in this lab (max %d).", maxFiles)
		}
		d.Files[q.Name] = q.Content
		a.saveLab(n)
		return map[string]any{"ok": true}, nil
	})
	del("/api/lab/{n}/file/{name}", func(r *http.Request) (any, error) {
		n, err := labNo(r.PathValue("n"))
		if err != nil {
			return nil, err
		}
		d := a.loadLab(n)
		delete(d.Files, r.PathValue("name"))
		a.saveLab(n)
		return map[string]any{"ok": true}, nil
	})
	post("/api/lab/{n}/obs", func(r *http.Request) (any, error) {
		n, err := labNo(r.PathValue("n"))
		if err != nil {
			return nil, err
		}
		var q struct {
			Row   string `json:"row"`
			Label string `json:"label"`
			Value string `json:"value"`
			OK    *bool  `json:"ok"`
		}
		if err := decode(r, &q); err != nil {
			return nil, err
		}
		if len(q.Value) > 600 || len(q.Label) > 200 || len(q.Row) > 8 {
			return nil, bad("Entry too long.")
		}
		d := a.loadLab(n)
		d.Obs[q.Row] = Obs{Label: q.Label, Value: q.Value, OK: q.OK}
		a.saveLab(n)
		return map[string]any{"ok": true}, nil
	})
	post("/api/lab/{n}/conclusion", func(r *http.Request) (any, error) {
		n, err := labNo(r.PathValue("n"))
		if err != nil {
			return nil, err
		}
		var q struct{ Text string }
		if err := decode(r, &q); err != nil {
			return nil, err
		}
		if len(q.Text) > 6000 {
			return nil, bad("Conclusion is too long.")
		}
		a.loadLab(n).Conclusion = q.Text
		a.saveLab(n)
		return map[string]any{"ok": true}, nil
	})
	post("/api/lab/{n}/answer", func(r *http.Request) (any, error) {
		n, err := labNo(r.PathValue("n"))
		if err != nil {
			return nil, err
		}
		var q struct{ Key, Value string }
		if err := decode(r, &q); err != nil {
			return nil, err
		}
		if len(q.Key) > 40 || len(q.Value) > 4000 {
			return nil, bad("Answer too long.")
		}
		a.loadLab(n).Answers[q.Key] = q.Value
		a.saveLab(n)
		return map[string]any{"ok": true}, nil
	})
	post("/api/lab/{n}/evidence", func(r *http.Request) (any, error) {
		n, err := labNo(r.PathValue("n"))
		if err != nil {
			return nil, err
		}
		var q Evidence
		if err := decode(r, &q); err != nil {
			return nil, err
		}
		if len(q.Out) > maxOut {
			q.Out = q.Out[:maxOut] + "\n... (output cut)"
		}
		if len(q.Cmd) > 400 {
			q.Cmd = q.Cmd[:400]
		}
		q.TS = now()
		d := a.loadLab(n)
		d.Evidence = append(d.Evidence, q)
		if len(d.Evidence) > maxEvidence {
			d.Evidence = d.Evidence[len(d.Evidence)-maxEvidence:]
		}
		a.saveLab(n)
		return map[string]any{"ok": true}, nil
	})
	post("/api/lab/{n}/check", func(r *http.Request) (any, error) {
		n, err := labNo(r.PathValue("n"))
		if err != nil {
			return nil, err
		}
		var q struct {
			Key    string `json:"key"`
			Title  string `json:"title"`
			Pass   bool   `json:"pass"`
			Detail string `json:"detail"`
		}
		if err := decode(r, &q); err != nil {
			return nil, err
		}
		if q.Key == "" || len(q.Key) > 40 || len(q.Title) > 160 || len(q.Detail) > 800 {
			return nil, bad("Invalid check.")
		}
		d := a.loadLab(n)
		old, had := d.Checks[q.Key]
		if had && old.Pass && !q.Pass { // keep an earlier pass; only record the latest detail
			old.Detail = q.Detail
			d.Checks[q.Key] = old
		} else {
			d.Checks[q.Key] = Check{Title: q.Title, Pass: q.Pass, Detail: q.Detail, TS: now()}
		}
		a.saveLab(n)
		return map[string]any{"ok": true, "progress": a.progress()}, nil
	})
	post("/api/lab/{n}/reset", func(r *http.Request) (any, error) {
		n, err := labNo(r.PathValue("n"))
		if err != nil {
			return nil, err
		}
		a.labs[n] = newLabData()
		os.Remove(a.labPath(n))
		return map[string]any{"ok": true}, nil
	})
	post("/api/reset", func(r *http.Request) (any, error) {
		var q struct{ Confirm string }
		if err := decode(r, &q); err != nil {
			return nil, err
		}
		if q.Confirm != "RESET" {
			return nil, bad("Type RESET to confirm.")
		}
		for n := 1; n <= 16; n++ {
			a.labs[n] = newLabData()
			os.Remove(a.labPath(n))
		}
		return map[string]any{"ok": true}, nil
	})
	a.routesPDF(mux)
	mux.HandleFunc("GET /instructor/solutions.js", func(w http.ResponseWriter, r *http.Request) {
		if a.instr == nil {
			http.NotFound(w, r)
			return
		}
		b, err := fs.ReadFile(a.instr, "solutions.js")
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		w.Write(b)
	})
	mux.Handle("GET /", http.FileServer(http.FS(static)))
	return a.guard(mux)
}

func trimN(s string, n int) string {
	s = strings.TrimSpace(s)
	r := []rune(s)
	if len(r) > n {
		return string(r[:n]) + "..."
	}
	return s
}
