# Running

.PHONY: setup
setup: ## Get a fresh clone ready to run
	@test -f api/.env || { cp api/.env.example api/.env; \
		linking_key=$$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n'); \
		sed -i "s/^LINKING_HMAC_KEY=$$/LINKING_HMAC_KEY=$$linking_key/" api/.env; \
		publication_key=$$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n'); \
		sed -i "s/^PUBLICATION_SECRET_KEY=$$/PUBLICATION_SECRET_KEY=$$publication_key/" api/.env; \
		echo "Wrote api/.env from the example. Check the database URLs in it."; }
	$(MAKE) web-install
	$(MAKE) migrate

.PHONY: api
api: need-db ## Run the API
	cd api && go run ./cmd/server

.PHONY: web
web: ## Run the site
	cd web && PORT=$(WEB_PORT) bun run dev

.PHONY: proxy
proxy: ## Run the local nginx proxy on port 8000
	$(NGINX) -g 'daemon off;'

PHOTOS_DIR = $(CURDIR)/api/uploads/photos

.PHONY: photos
photos:
	docker build -t illarin-photos:local photos
	mkdir -p $(PHOTOS_DIR)
	docker run --rm --init --name illarin-photos --network none --user "$$(id -u):$$(id -g)" \
		--read-only --tmpfs /tmp:size=1g,mode=1777 --shm-size 256m --memory 2g \
		--cap-drop ALL --security-opt no-new-privileges \
		-v "$(PHOTOS_DIR):/run/photos" illarin-photos:local

.PHONY: web-install
web-install: ## Install the site's locked dependencies
	cd web && bun install --frozen-lockfile
