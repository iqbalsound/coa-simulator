// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.

package app

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"coasim/internal/pdf"
)

// LabTitles are the 16 lab titles of the CS-463 Lab Manual (one per week).
var LabTitles = [17]string{"",
	"Lab Environment and the Compilation Pipeline", "Data Representation: Bytes, Byte Order and Bit Operations", "Integers: Two's Complement, Overflow and Sanitizers",
	"Floating Point and the IEEE 754 Format", "Reading and Writing x86-64 Assembly", "Arithmetic and Control Flow in Assembly", "Procedures, the Stack and Arrays",
	"Structures, Pointers and Debugging with GDB", "Memory Safety, Buffer Overflows and Defenses", "Floating-Point Code, SIMD and the RISC-V and MIPS ISAs",
	"Y86-64 Programming and Instruction Encoding", "Logic Design: Gates, Multiplexors and the ALU in Verilog", "Registers, Memory and the Clock", "A Sequential Processor in Verilog",
	"Pipelining and Hazards", "Capstone: Performance Study of a Program on Your Machine"}

func (a *App) header(d *pdf.Doc, title string) {
	st := a.student
	d.Banner(CourseName+" - "+title, CourseCode+" | "+CourseTerm+" | "+Author+", "+AuthorTitle+", "+AuthorDept)
	name, roll, sec := "(not entered)", "(not entered)", "-"
	if st.Name != "" {
		name, roll, sec = st.Name, st.Roll, st.Section
		if sec == "" {
			sec = "-"
		}
	}
	d.Table([]string{"Student", "Roll no.", "Section", "Date", "Simulator"}, [][]string{{name, roll, sec, time.Now().Format("02 Jan 2006"), AppName + " " + a.Version + " (" + a.Edition + ")"}}, []float64{3, 2, 1.2, 1.6, 3})
}

func (a *App) labReport(n int) []byte {
	d := a.loadLab(n)
	doc := pdf.New()
	a.header(doc, fmt.Sprintf("Lab %02d Report", n))
	doc.H1(fmt.Sprintf("Lab %02d: %s", n, LabTitles[n]))
	// checks
	doc.H2("Guided tasks and Student Task (checked by the simulator)")
	rows := [][]string{}
	for i, k := range sortedKeys(d.Checks) {
		c := d.Checks[k]
		st := "NOT DONE"
		if c.Pass {
			st = "PASS"
		}
		rows = append(rows, []string{fmt.Sprint(i + 1), c.Title, st, trimN(c.Detail, 120)})
	}
	if len(rows) == 0 {
		doc.P("No task has been checked yet.")
	} else {
		doc.Table([]string{"S. No", "Task", "Status", "Evidence"}, rows, []float64{0.7, 4, 1.3, 5})
	}
	// observations
	doc.H2("Observations")
	orows := [][]string{}
	for _, k := range sortedKeys(d.Obs) {
		o := d.Obs[k]
		v := "-"
		if strings.TrimSpace(o.Value) != "" {
			v = o.Value
		}
		chk := ""
		if o.OK != nil {
			if *o.OK {
				chk = "matches simulator"
			} else {
				chk = "differs"
			}
		}
		orows = append(orows, []string{k, o.Label, v, chk})
	}
	if len(orows) == 0 {
		doc.P("The observations table is empty.")
	} else {
		doc.Table([]string{"S. No", "Item", "Your result", "Check"}, orows, []float64{0.7, 4, 4, 1.8})
	}
	if len(d.Answers) > 0 {
		doc.H2("Student Task answers")
		ar := [][]string{}
		for _, k := range sortedKeys(d.Answers) {
			ar = append(ar, []string{k, trimN(d.Answers[k], 300)})
		}
		doc.Table([]string{"Item", "Answer"}, ar, []float64{2, 9})
	}
	doc.H2("Conclusion")
	if strings.TrimSpace(d.Conclusion) == "" {
		doc.P("(no conclusion written)")
	} else {
		doc.P(d.Conclusion)
	}
	// evidence
	doc.H2("Evidence: terminal and tool transcript (last entries)")
	ev := d.Evidence
	if len(ev) > 14 {
		ev = ev[len(ev)-14:]
	}
	if len(ev) == 0 {
		doc.P("No commands were run in this lab yet.")
	}
	for _, e := range ev {
		lines := strings.Split(strings.TrimRight(e.Out, "\n"), "\n")
		if len(lines) > 12 {
			lines = append(lines[:12], "...")
		}
		doc.Code("$ " + e.Cmd + "\n" + strings.Join(lines, "\n"))
	}
	// marking
	doc.H2("Marking (instructor)")
	doc.Table([]string{"S. No", "Component", "Marks", "Obtained"}, [][]string{{"1", "Guided tasks completed and verified", "40", ""}, {"2", "Student Task", "30", ""}, {"3", "Observations table", "15", ""}, {"4", "Conclusion", "10", ""}, {"5", "Neatness and timely submission", "5", ""}, {"", "Total", "100", ""}}, []float64{0.7, 6, 1.2, 1.5})
	return doc.Bytes()
}

func (a *App) courseReport() []byte {
	doc := pdf.New()
	a.header(doc, "Course Progress Summary")
	doc.H1("Progress over the 16 labs")
	rows := [][]string{}
	for _, p := range a.progress() {
		st := "not started"
		if p.Total > 0 && p.Passed == p.Total {
			st = "all checks passed"
		} else if p.Total > 0 {
			st = fmt.Sprintf("%d of %d checks passed", p.Passed, p.Total)
		}
		rows = append(rows, []string{fmt.Sprint(p.Lab), LabTitles[p.Lab], st, fmt.Sprint(p.Obs), fmt.Sprint(p.Concl)})
	}
	doc.Table([]string{"Lab", "Title", "Checks", "Observations filled", "Conclusion words"}, rows, []float64{0.6, 5, 3, 1.6, 1.6})
	return doc.Bytes()
}

func (a *App) routesPDF(mux *http.ServeMux) {
	send := func(w http.ResponseWriter, name string, b []byte) {
		w.Header().Set("Content-Type", "application/pdf")
		w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
		w.Write(b)
	}
	mux.HandleFunc("GET /api/report/{n}", func(w http.ResponseWriter, r *http.Request) {
		a.mu.Lock()
		defer a.mu.Unlock()
		s := strings.TrimSuffix(r.PathValue("n"), ".pdf")
		if s == "all" {
			send(w, "CS-463_course_summary.pdf", a.courseReport())
			return
		}
		n, err := labNo(s)
		if err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		send(w, fmt.Sprintf("CS-463_Lab%02d_report.pdf", n), a.labReport(n))
	})
}
