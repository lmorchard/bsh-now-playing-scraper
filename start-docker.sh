#!/bin/bash
(cd bsh-now-playing-scraper; docker build -t lmorchard/bsh-spy .)
docker kill bsh-spy
docker rm bsh-spy
docker run -d --env-file ./.env \
	--restart unless-stopped \
	-v `pwd`/data:/app/data \
	--name bsh-spy \
	lmorchard/bsh-spy

