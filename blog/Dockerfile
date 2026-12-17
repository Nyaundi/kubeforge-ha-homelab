# Build the static site, then serve it from an unprivileged nginx (UID 101, port 8080).
FROM hugomods/hugo:debian-0.165.0 AS build
WORKDIR /src
COPY . .
RUN hugo --minify --gc --destination /public

FROM nginxinc/nginx-unprivileged:1.31.7-alpine3.24
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /public /usr/share/nginx/html
EXPOSE 8080
