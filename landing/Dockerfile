# NJ Tours & Travels landing page (github.com/Nyaundi/NJtours), served at https://njsafaris.com/.
# Pinned to a commit; bump NJTOURS_REF to ship site changes.
FROM alpine/git:v2.56.1 AS src
ARG NJTOURS_REF=f7b6a49361442b04706ddafd0bd6a93b492b289a
WORKDIR /src
RUN git init -q . \
 && git fetch -q --depth 1 https://github.com/Nyaundi/NJtours "${NJTOURS_REF}" \
 && git checkout -q FETCH_HEAD \
 && rm -rf .git .github build.py README.md .gitignore \
 # build.py used a placeholder domain; canonical/og/sitemap/robots must name the real host.
 && grep -rlF 'https://www.njtoursandtravels.co.ke' . | xargs sed -i 's#https://www.njtoursandtravels.co.ke#https://njsafaris.com#g' \
 # Version CSS/JS URLs: the blog used to own /css/style.css on this host and Cloudflare
 # cached it for 7 days, so an unversioned URL can serve the wrong stylesheet.
 && v=$(echo "${NJTOURS_REF}" | cut -c1-7) \
 && sed -i -E "s#(href=\"css/style\.css)\"#\1?v=$v\"#; s#(src=\"js/main\.js)\"#\1?v=$v\"#" ./*.html

FROM nginxinc/nginx-unprivileged:1.31.7-alpine3.24
USER root
RUN apk upgrade --no-cache
USER 101
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=src /src /usr/share/nginx/html
EXPOSE 8080
