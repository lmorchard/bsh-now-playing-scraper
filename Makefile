.PHONY: help install start seed auth whoami playlists docker

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

install: ## Install npm dependencies
	npm install

start: ## Run the now-playing scraper bot
	npm start

seed: ## Build/rebuild the seen-tracks cache from the current playlist
	node utils/get-playlist.js

auth: ## Run the Spotify OAuth flow to obtain tokens
	node utils/auth.js

whoami: ## Print the authenticated Spotify user
	node utils/whoami.js

playlists: ## List the authenticated user's playlists
	node utils/list-playlists.js

docker: ## Build and (re)start the Docker container
	./start-docker.sh
