#!/bin/sh
set -eu
cd /usr/share/nginx/html
for page in index.html about/index.html faqs/index.html list/category/index.html list/detail/index.html list/category/detail/index.html; do
    dest="/app/seo-templates/$page"
    mkdir -p "$(dirname "$dest")"
    cp "$page" "$dest.tmp"
    mv "$dest.tmp" "$dest"
done
