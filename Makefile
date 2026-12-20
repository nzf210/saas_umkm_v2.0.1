.PHONY: up down down-hard logs psql build-workflows import publish start resume test-api seed migrate pull test-app deploy check health verify

# Podman-first. Untuk Docker: make up COMPOSE="docker compose" ENGINE=docker
COMPOSE ?= podman-compose
ENGINE ?= podman
PG_CONTAINER ?= umkm-postgres
N8N_CONTAINER ?= umkm-n8n

up:
	$(COMPOSE) up -d

down:
	$(COMPOSE) down

# Menghapus container + volume (database ikut terhapus!)
down-hard:
	$(COMPOSE) down -v

pull:
	$(COMPOSE) pull

logs:
	$(ENGINE) logs -f $(N8N_CONTAINER)

psql:
	$(ENGINE) exec -it $(PG_CONTAINER) psql -U umkm -d umkm

# Regenerasi workflows/*.json dari tools/
build-workflows:
	node tools/build.mjs

# Import via CLI. Credential tetap perlu dipilih di UI n8n.
import:
	$(ENGINE) exec $(N8N_CONTAINER) n8n import:workflow --separate --input=/workspace/workflows

# Publish semua workflow (01-08) setelah import. Tunggu ~20 detik agar trigger aktif.
publish:
	@for id in QuotaStop0800001 tbPzs0nr4bwsLzW5 Ne2mN5r9BqoqOFPz jhzg2tTxvunu1NSJ uPEvhn8MivTTXQ7u FlR50KDO97aK7yXp vscFAQhZbFSiUEde tO16sBBxkucML2yM; do \
		$(ENGINE) exec $(N8N_CONTAINER) n8n publish:workflow --id=$$id 2>&1 | grep -E "Publishing|Error|error" || true; \
	done

# Mulai / lanjutkan loop otonom 02 -> 06 -> 02 sampai task habis atau kuota habis.
start:
	curl -s -X POST http://localhost:5678/webhook/umkm/orchestrate \
		-H 'content-type: application/json' -d '{}'
	@echo

# Resume otomasi 02-06 setelah kuota/kredensial AI diperbaiki, lalu mulai loop lagi (bot 07 tetap aktif).
resume:
	@for id in Ne2mN5r9BqoqOFPz jhzg2tTxvunu1NSJ uPEvhn8MivTTXQ7u FlR50KDO97aK7yXp vscFAQhZbFSiUEde; do \
		$(ENGINE) exec $(N8N_CONTAINER) n8n publish:workflow --id=$$id 2>&1 | grep -E "Publishing|Error|error" || true; \
	done
	@sleep 5
	@$(MAKE) start

test-api:
	curl -s -X POST http://localhost:5678/webhook/umkm/api \
		-H 'content-type: application/json' \
		-d '{"action":"health"}'
	@echo

# Test e2e auth aplikasi (app/). NODE_ENV=production di env ini menyembunyikan devDependencies.
deploy:
	node tools/deploy-app.mjs

# Healthcheck staging: proses hidup + DB tersambung (/api/v1/ready).
health:
	curl -fsS http://127.0.0.1:3000/api/v1/health
	@echo
	curl -fsS http://127.0.0.1:3000/api/v1/ready
	@echo

check:
	node tools/check-02.mjs && node tools/check-06.mjs && node tools/check-07.mjs && node tools/check-08.mjs

# Validasi lengkap sebelum review staging: workflow + unit test app + deploy + health.
verify: check test-app deploy health

test-app:
	NODE_ENV=test npm install --include=dev --prefix app
	NODE_ENV=test npm test --prefix app

seed:
	$(ENGINE) exec -i $(PG_CONTAINER) psql -U umkm -d umkm < sql/005_seed.sql
	$(ENGINE) exec -i $(PG_CONTAINER) psql -U umkm -d umkm < sql/006_roadmap_alignment.sql

# Selaraskan database existing dengan baseline docs v0.1 (aman diulang).
migrate:
	$(ENGINE) exec -i $(PG_CONTAINER) psql -U umkm -d umkm < sql/006_roadmap_alignment.sql
