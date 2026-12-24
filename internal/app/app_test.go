// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.

package app

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func newTest(t *testing.T) (*App, http.Handler) {
	a := New("test", t.TempDir(), "Student", nil)
	return a, a.Handler(fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("<html>ok</html>")}})
}

func call(h http.Handler, method, path string, body any, hdr bool) *httptest.ResponseRecorder {
	var b []byte
	if body != nil {
		b, _ = json.Marshal(body)
	}
	r := httptest.NewRequest(method, "http://127.0.0.1:8766"+path, bytes.NewReader(b))
	if hdr {
		r.Header.Set("X-COA", "1")
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestSecurity(t *testing.T) {
	_, h := newTest(t)
	if w := call(h, "POST", "/api/student", Student{"Ali Khan", "CS-1", ""}, false); w.Code != 403 {
		t.Fatalf("POST without header must be refused, got %d", w.Code)
	}
	r := httptest.NewRequest("GET", "http://evil.example.com/api/state", nil)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatalf("foreign host must be refused, got %d", w.Code)
	}
	if w := call(h, "GET", "/instructor/solutions.js", nil, false); w.Code != 404 {
		t.Fatalf("student edition must not serve solutions, got %d", w.Code)
	}
}

func TestStudentAndSettings(t *testing.T) {
	a, h := newTest(t)
	if w := call(h, "POST", "/api/student", Student{"A", "x", ""}, true); w.Code != 400 {
		t.Fatalf("bad student accepted: %d", w.Code)
	}
	if w := call(h, "POST", "/api/student", Student{"Ali Khan", "CS-463/01", "A"}, true); w.Code != 200 {
		t.Fatalf("good student refused: %d %s", w.Code, w.Body.String())
	}
	s := defaultSettings()
	s.Profile.L1.KB = 33 // sets not a power of two
	if w := call(h, "POST", "/api/settings", s, true); w.Code != 400 {
		t.Fatalf("invalid cache geometry accepted")
	}
	s = defaultSettings()
	s.Profile.L1.KB, s.Profile.L1.Ways, s.Profile.GHz = 64, 4, 2.4
	if w := call(h, "POST", "/api/settings", s, true); w.Code != 200 {
		t.Fatalf("valid settings refused: %s", w.Body.String())
	}
	b := New("t", a.Dir, "Student", nil)
	if b.getStudent().Name != "Ali Khan" || b.settings.Profile.GHz != 2.4 {
		t.Fatalf("state not persisted: %+v", b.settings.Profile)
	}
}

func TestLabStorageChecksAndReport(t *testing.T) {
	a, h := newTest(t)
	if w := call(h, "POST", "/api/lab/5/file", map[string]string{"Name": "../x.s", "Content": "x"}, true); w.Code != 400 {
		t.Fatalf("path traversal accepted")
	}
	call(h, "POST", "/api/lab/5/file", map[string]string{"Name": "max2.s", "Content": "ret"}, true)
	call(h, "POST", "/api/lab/5/check", map[string]any{"key": "t1", "title": "Student Task", "pass": true, "detail": "6/6 tests"}, true)
	call(h, "POST", "/api/lab/5/check", map[string]any{"key": "t1", "title": "Student Task", "pass": false, "detail": "later run failed"}, true)
	call(h, "POST", "/api/lab/5/obs", map[string]any{"row": "1", "label": "exit status of add", "value": "12"}, true)
	call(h, "POST", "/api/lab/5/conclusion", map[string]any{"Text": "The first six arguments arrive in registers."}, true)
	call(h, "POST", "/api/lab/5/evidence", map[string]any{"cmd": "./add; echo $?", "out": "12\n"}, true)
	d := a.loadLab(5)
	if !d.Checks["t1"].Pass || d.Files["max2.s"] != "ret" || d.Obs["1"].Value != "12" {
		t.Fatalf("lab data wrong: %+v", d)
	}
	for _, p := range []string{"/api/report/5.pdf", "/api/report/all"} {
		w := call(h, "GET", p, nil, false)
		if w.Code != 200 || !strings.HasPrefix(w.Body.String(), "%PDF") {
			t.Fatalf("%s: code %d", p, w.Code)
		}
	}
	if w := call(h, "POST", "/api/lab/5/reset", nil, true); w.Code != 200 || len(a.loadLab(5).Files) != 0 {
		t.Fatalf("reset failed")
	}
}
