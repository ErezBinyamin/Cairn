.DEFAULT_GOAL := help

IMAGE_NAME ?= fred-clone
KEEPFILE   ?= .build.stamp
DEPS       := Dockerfile package.json server.js $(shell find public -type f ! -name '*.bak')
BFLAGS     ?=
RFLAGS     ?= -p 3000:3000 --rm \
	      -v "$(CURDIR)/server.js:/app/server.js:ro" \
	      -v "$(CURDIR)/public:/app/public:ro" \
	      -e FRED_API_KEY
SFLAGS     ?= -it --rm

.PHONY: help build clean rebuild run shell

help: ## Show this help menu
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z_-]+:.*?## / {printf "  %-10s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

build: $(KEEPFILE) ## Build image only when dependencies change

$(KEEPFILE): $(DEPS)
	docker build $(BFLAGS) --tag $(IMAGE_NAME) .
	touch $(KEEPFILE)

clean: ## Remove built containers, image, artifacts, and stamp file
	-docker ps -aq --filter "ancestor=$(IMAGE_NAME)" | xargs -r docker rm -f
	-docker image inspect $(IMAGE_NAME) >/dev/null 2>&1 && docker image rm -f $(IMAGE_NAME) || true
	rm -f $(KEEPFILE) node_modules .cache dist build

rebuild: clean ## Force a clean rebuild without cache
	docker build $(BFLAGS) --no-cache --tag $(IMAGE_NAME) .
	touch $(KEEPFILE)

run: build ## Build if needed, then run the container
	docker run $(RFLAGS) $(IMAGE_NAME)

shell: build ## Build if needed, then open an interactive /bin/sh shell
	docker run $(SFLAGS) --entrypoint /bin/sh $(IMAGE_NAME)
