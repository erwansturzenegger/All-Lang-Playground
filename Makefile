.PHONY: up down logs build langs lang dev
LANGS := $(patsubst langs/%/Dockerfile,%,$(wildcard langs/*/Dockerfile))

up:      ## demarre le core
	docker compose up -d --build
down:
	docker compose down
logs:
	docker compose logs -f core
build:   ## build l'image core
	docker compose build core
langs:   ## build toutes les images de langage
	@for l in $(LANGS); do echo "== $$l"; docker build -t alllang-$$l:latest langs/$$l || exit 1; done
lang:    ## make lang L=java
	@test -n "$(L)" || (echo "usage: make lang L=java"; exit 1)
	docker build -t alllang-$(L):latest langs/$(L)
dev:     ## frontend en watch + serveur Go sert l'UI depuis frontend build (PG_STATIC_DIR=server/web)
	@mkdir -p .dev/workspace
	(cd frontend && npm run watch) & \
	cd server && PG_STATIC_DIR=$(CURDIR)/server/web PG_WORKSPACE=$(CURDIR)/.dev/workspace \
	  PG_LANGS_DIR=$(CURDIR)/langs go run .
