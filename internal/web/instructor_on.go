// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.

//go:build instructor

package web

import (
	"embed"
	"io/fs"
)

//go:embed instructor
var instr embed.FS

// Edition is "Instructor" when built with -tags instructor.
const Edition = "Instructor"

// Instructor returns the model solutions (instructor copy only).
func Instructor() fs.FS { sub, _ := fs.Sub(instr, "instructor"); return sub }
