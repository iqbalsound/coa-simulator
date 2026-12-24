# Handy shortcuts. Everything also works with plain `go` commands.
VERSION := $(shell cat VERSION)

.PHONY: run test vet fmt build package clean instructor listings instructor-dist student-tree
run:      ## dry run from source (opens the simulator, nothing is installed)
	go run ./cmd/coa-simulator
test:     ## Go tests with the race detector + JavaScript tests
	@if [ -f tools/gen_solutions.py ]; then python3 tools/gen_solutions.py > /dev/null; fi
	CGO_ENABLED=1 go test -race ./...
	node --test web-tests/*.test.js
vet:
	go vet ./...
fmt:      ## fail if any file needs gofmt
	@test -z "$$(gofmt -l .)" || (gofmt -l . && exit 1)
build:    ## native binary in ./build/
	CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X main.Version=$(VERSION)" -o build/coa-simulator ./cmd/coa-simulator
package:  ## DEB + RPM + Windows installer in ./dist/ (see build.sh for tool requirements)
	./build.sh $(VERSION)
clean:
	rm -rf build dist

instructor: ## run the instructor edition (model solutions) from source
	go run -tags instructor ./cmd/coa-simulator
listings: ## refresh GCC/objdump listings with YOUR toolchain (e.g. GCC 15 on Kubuntu 26.04)
	python3 tools/gen_listings.py && python3 tools/bundle.py

instructor-dist: ## build the instructor edition files into dist-instructor/ (keep them private)
	INSTRUCTOR=1 ./build.sh
student-tree: ## copy of the repository WITHOUT model solutions, safe for a public GitHub repository
	./tools/student_tree.sh
