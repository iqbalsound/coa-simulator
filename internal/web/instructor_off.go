// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.

//go:build !instructor

package web

import "io/fs"

// Edition is "Student" in the default build: no model solutions are compiled in.
const Edition = "Student"

// Instructor returns nil in the student build.
func Instructor() fs.FS { return nil }
