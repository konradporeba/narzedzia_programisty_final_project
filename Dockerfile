# syntax=docker/dockerfile:1

# AMD64 (x86_64) Ubuntu base. Build with: docker buildx build --platform linux/amd64 .
# The image itself is architecture-neutral; buildx selects the amd64 variant.
FROM ubuntu:24.04

# Which target platform buildx is building for (informational; no arch-specific steps needed).
ARG TARGETARCH=amd64

# Install nginx to serve the static frontend.
RUN apt-get update \
    && apt-get install -y --no-install-recommends nginx \
    && rm -rf /var/lib/apt/lists/* \
    # remove the packaged default site so ours can own port 80
    && rm -f /etc/nginx/sites-enabled/default

# nginx server block for the app.
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf

# The frontend-only app: no build step, just static files.
COPY index.html style.css app.js /usr/share/nginx/html/

EXPOSE 80

# Run nginx in the foreground.
CMD ["nginx", "-g", "daemon off;"]
