#!/bin/sh
# Fetches the contract dependencies at the exact commits the product was built and tested with.
set -eu
cd "$(dirname "$0")/.."
get() { # url dir ref
  [ -d "lib/$2" ] && return 0
  git clone -q "$1" "lib/$2"
  (cd "lib/$2" && git checkout -q "$3")
  rm -rf "lib/$2/.git"
}
get https://github.com/foundry-rs/forge-std forge-std v1.17.0
get https://github.com/eth-infinitism/account-abstraction account-abstraction abff2aca61a8f0934e533d0d352978055fddbd96
get https://github.com/coinbase/smart-wallet smart-wallet a4e83fd36c47b64cb4e21e1fa6bb9b04181a66da
get https://github.com/base-org/webauthn-sol webauthn-sol 619f20ab0f074fef41066ee4ab24849a913263b2
get https://github.com/vectorized/solady solady c4c96607cb3aa3807b14c81ae2015bcba061f8fc
get https://github.com/openzeppelin/openzeppelin-contracts openzeppelin-contracts 5705e8208bc92cd82c7bcdfeac8dbc7377767d96
get https://github.com/openzeppelin/openzeppelin-contracts openzeppelin-contracts-v4 v4.9.6
get https://github.com/rdubois-crypto/FreshCryptoLib FreshCryptoLib 76f3f135b7b27d2aa519f265b56bfc49a2573ab5
rm -rf lib/FreshCryptoLib/solidity/tests
