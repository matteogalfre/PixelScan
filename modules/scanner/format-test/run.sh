#!/bin/sh
# Teste Format.java (vraies proportions d'une feuille vue de biais) sur l'ordinateur, sans Android.
set -e
ici=$(cd "$(dirname "$0")" && pwd)
sortie=$(mktemp -d)
javac -d "$sortie" "$ici/../android/src/main/java/expo/modules/scanner/Format.java" "$ici/FormatTest.java"
java -cp "$sortie" FormatTest
