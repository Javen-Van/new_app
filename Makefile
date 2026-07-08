PNPM ?= pnpm
IMAGE ?= local-markdown-workbench

.PHONY: install dev build start typecheck smoke docker-build docker-run

install:
	$(PNPM) install

dev:
	$(PNPM) dev

build:
	$(PNPM) build

start:
	$(PNPM) start

typecheck:
	$(PNPM) typecheck

smoke:
	$(PNPM) build
	$(PNPM) smoke

docker-build:
	docker build -t $(IMAGE) .

docker-run:
	docker run --rm -e ELECTRON_DISABLE_SANDBOX=1 $(IMAGE)

