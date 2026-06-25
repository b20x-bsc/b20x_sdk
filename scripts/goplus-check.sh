#!/usr/bin/env bash
set -euo pipefail

: "${TOKEN_ADDRESS:?missing TOKEN_ADDRESS}"
: "${CHAIN_ID:=56}"
: "${GOPLUS_BASE_URL:=https://api.gopluslabs.io/api/v1/token_security}"

curl -s "${GOPLUS_BASE_URL}/${CHAIN_ID}?contract_addresses=${TOKEN_ADDRESS}"

