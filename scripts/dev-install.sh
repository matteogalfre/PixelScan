#!/usr/bin/env bash
# Build signé + installation sur le téléphone branché.
# Depuis le passage à la clé de publication, une APK signée avec l'ancienne clé de debug
# ne s'installerait plus par-dessus : les essais passent donc aussi par build-apk.sh.
# EXPO_PUBLIC_SANS_VERROU=1 scripts/dev-install.sh : version d'essai sans empreinte.
exec "$(dirname "$0")/build-apk.sh" --install
