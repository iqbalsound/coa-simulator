// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.

package app

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

// ---------------------------------------------------------------- machine profile & settings (everything customisable)

type CacheLevel struct {
	KB   int `json:"kb"`
	Ways int `json:"ways"`
	Line int `json:"line"`
	Lat  int `json:"lat"`
}

type Profile struct {
	Name              string     `json:"name"`
	GHz               float64    `json:"ghz"`
	Cores             int        `json:"cores"`
	RAMMB             int        `json:"ramMB"`
	L1                CacheLevel `json:"l1"`
	L2                CacheLevel `json:"l2"`
	L3                CacheLevel `json:"l3"`
	MemLat            int        `json:"memLat"`
	MLP               float64    `json:"mlp"`
	MispredictPenalty int        `json:"mispredictPenalty"`
	Predictor         string     `json:"predictor"`
	CPIBase           float64    `json:"cpiBase"`
	Model             string     `json:"model"`
}

type Settings struct {
	Theme          string  `json:"theme"`
	Profile        Profile `json:"profile"`
	Prebuilt       bool    `json:"prebuilt"`       // lab files are created in the workspace
	ToolsInstalled bool    `json:"toolsInstalled"` // gcc, gdb ... already installed in the virtual machine
	ASLR           bool    `json:"aslr"`
	Endian         string  `json:"endian"`  // little | big (byte-order experiments)
	Forward        bool    `json:"forward"` // pipeline forwarding
	Predict        string  `json:"predict"` // taken | nottaken
	FontSize       int     `json:"fontSize"`
	Speed          int     `json:"speed"` // steps per second for "Run"
	MemSize        int     `json:"memSize"`
	Compiler       string  `json:"compiler"`
	Narration      bool    `json:"narration"`
}

func defaultProfile() Profile {
	return Profile{Name: "Typical laptop", GHz: 3.0, Cores: 4, RAMMB: 8192, L1: CacheLevel{32, 8, 64, 4}, L2: CacheLevel{512, 8, 64, 14}, L3: CacheLevel{8192, 16, 64, 42},
		MemLat: 200, MLP: 10, MispredictPenalty: 18, Predictor: "2bit", CPIBase: 0.55, Model: "Virtual CPU x86-64 @ 3.00 GHz"}
}

func defaultSettings() Settings {
	return Settings{Theme: "dark", Profile: defaultProfile(), Prebuilt: true, ToolsInstalled: true, ASLR: true, Endian: "little", Forward: true, Predict: "taken", FontSize: 14, Speed: 4, MemSize: 65536, Compiler: "gcc (Ubuntu 15.2.0) 15.2.0", Narration: true}
}

func pow2(n int) bool { return n > 0 && n&(n-1) == 0 }

func validCache(name string, c CacheLevel, minKB, maxKB int) error {
	if c.KB < minKB || c.KB > maxKB || c.Ways < 1 || c.Ways > 64 || !pow2(c.Line) || c.Line < 16 || c.Line > 256 || c.Lat < 1 || c.Lat > 500 {
		return bad("%s: size must be %d-%d KB, ways 1-64, line size a power of two 16-256, latency 1-500 cycles.", name, minKB, maxKB)
	}
	sets := c.KB * 1024 / (c.Line * c.Ways)
	if sets < 1 || !pow2(sets) {
		return bad("%s: size / (line x ways) must give a power-of-two number of sets (currently %d).", name, sets)
	}
	return nil
}

func validSettings(s *Settings) error {
	p := &s.Profile
	if s.Theme != "dark" && s.Theme != "light" && s.Theme != "contrast" {
		s.Theme = "dark"
	}
	p.Name = strings.TrimSpace(p.Name)
	if p.Name == "" || len(p.Name) > 40 {
		return bad("Profile name must be 1-40 characters.")
	}
	if p.GHz < 0.2 || p.GHz > 7 || p.Cores < 1 || p.Cores > 128 || p.RAMMB < 256 || p.RAMMB > 4194304 {
		return bad("Clock must be 0.2-7 GHz, cores 1-128, RAM 256 MB - 4 TB.")
	}
	for _, c := range []struct {
		n string
		c CacheLevel
		a int
		b int
	}{{"L1", p.L1, 1, 1024}, {"L2", p.L2, 16, 65536}, {"L3", p.L3, 64, 1048576}} {
		if err := validCache(c.n, c.c, c.a, c.b); err != nil {
			return err
		}
	}
	if p.MemLat < 20 || p.MemLat > 2000 || p.MLP < 1 || p.MLP > 32 || p.MispredictPenalty < 2 || p.MispredictPenalty > 60 || p.CPIBase < 0.2 || p.CPIBase > 4 {
		return bad("Memory latency 20-2000 cycles, memory-level parallelism 1-32, mispredict penalty 2-60 cycles, base CPI 0.2-4.")
	}
	switch p.Predictor {
	case "2bit", "1bit", "gshare", "static-taken", "static-nottaken":
	default:
		p.Predictor = "2bit"
	}
	if s.Endian != "little" && s.Endian != "big" {
		s.Endian = "little"
	}
	if s.Predict != "taken" && s.Predict != "nottaken" {
		s.Predict = "taken"
	}
	if s.FontSize < 10 || s.FontSize > 24 {
		s.FontSize = 14
	}
	if s.Speed < 1 || s.Speed > 60 {
		s.Speed = 4
	}
	if s.MemSize < 4096 || s.MemSize > 1<<20 || !pow2(s.MemSize) {
		return bad("Y86 memory size must be a power of two between 4 KB and 1 MB.")
	}
	p.Model = strings.TrimSpace(p.Model)
	if len(p.Model) > 60 {
		return bad("CPU model text is too long.")
	}
	s.Compiler = strings.TrimSpace(s.Compiler)
	if s.Compiler == "" || len(s.Compiler) > 60 {
		s.Compiler = defaultSettings().Compiler
	}
	return nil
}

// ---------------------------------------------------------------- per-lab student work

type Evidence struct {
	TS  int64  `json:"ts"`
	Cmd string `json:"cmd"`
	Out string `json:"out"`
}
type Obs struct {
	Label string `json:"label"`
	Value string `json:"value"`
	OK    *bool  `json:"ok,omitempty"`
}
type Check struct {
	Title  string `json:"title"`
	Pass   bool   `json:"pass"`
	Detail string `json:"detail"`
	TS     int64  `json:"ts"`
}
type LabData struct {
	Files      map[string]string `json:"files"`
	Obs        map[string]Obs    `json:"obs"`
	Conclusion string            `json:"conclusion"`
	Evidence   []Evidence        `json:"evidence"`
	Checks     map[string]Check  `json:"checks"`
	Answers    map[string]string `json:"answers"`
	Visited    int64             `json:"visited"`
}

func newLabData() *LabData {
	return &LabData{Files: map[string]string{}, Obs: map[string]Obs{}, Checks: map[string]Check{}, Answers: map[string]string{}}
}

var fileRe = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9_.\-]{0,63}$`)

const (
	maxFile     = 256 << 10
	maxFiles    = 80
	maxEvidence = 120
	maxOut      = 3000
)

func (a *App) labPath(n int) string { return filepath.Join(a.Dir, fmt.Sprintf("lab%02d.json", n)) }
func (a *App) settingsPath() string { return filepath.Join(a.Dir, "settings.json") }

func writeAtomic(path string, b []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func (a *App) loadLab(n int) *LabData {
	if d, ok := a.labs[n]; ok {
		return d
	}
	d := newLabData()
	if b, err := os.ReadFile(a.labPath(n)); err == nil {
		_ = json.Unmarshal(b, d)
		if d.Files == nil {
			d.Files = map[string]string{}
		}
		if d.Obs == nil {
			d.Obs = map[string]Obs{}
		}
		if d.Checks == nil {
			d.Checks = map[string]Check{}
		}
		if d.Answers == nil {
			d.Answers = map[string]string{}
		}
	}
	a.labs[n] = d
	return d
}

func (a *App) saveLab(n int) {
	b, _ := json.MarshalIndent(a.labs[n], "", " ")
	_ = writeAtomic(a.labPath(n), b)
}

func labNo(s string) (int, error) {
	var n int
	if _, err := fmt.Sscanf(s, "%d", &n); err != nil || n < 1 || n > 16 {
		return 0, bad("Lab number must be 1-16.")
	}
	return n, nil
}

func (a *App) loadSettings() {
	a.settings = defaultSettings()
	if b, err := os.ReadFile(a.settingsPath()); err == nil {
		s := defaultSettings()
		if json.Unmarshal(b, &s) == nil && validSettings(&s) == nil {
			a.settings = s
		}
	}
}

func (a *App) saveSettings() {
	b, _ := json.MarshalIndent(a.settings, "", " ")
	_ = writeAtomic(a.settingsPath(), b)
}

// progress summary used by the sidebar and the course report
type LabProgress struct {
	Lab    int `json:"lab"`
	Passed int `json:"passed"`
	Total  int `json:"total"`
	Obs    int `json:"obs"`
	Concl  int `json:"concl"`
}

func (a *App) progress() []LabProgress {
	out := []LabProgress{}
	for n := 1; n <= 16; n++ {
		d := a.loadLab(n)
		p := LabProgress{Lab: n, Total: len(d.Checks)}
		for _, c := range d.Checks {
			if c.Pass {
				p.Passed++
			}
		}
		for _, o := range d.Obs {
			if strings.TrimSpace(o.Value) != "" {
				p.Obs++
			}
		}
		p.Concl = len(strings.Fields(d.Conclusion))
		out = append(out, p)
	}
	return out
}

func sortedKeys[V any](m map[string]V) []string {
	k := make([]string, 0, len(m))
	for x := range m {
		k = append(k, x)
	}
	sort.Strings(k)
	return k
}

func now() int64 { return time.Now().Unix() }
