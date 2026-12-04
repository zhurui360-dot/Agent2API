# Agent2API gateway on orkestr.
#
# The upstream repo builds a Rust server from source (multi-stage, ~10+ min on a
# fast machine). orkestr's free plan caps a build at 15 minutes and gives the
# builder little RAM, so compiling here is a coin flip. The project already
# publishes a prebuilt multi-arch image on Docker Hub, so this Dockerfile is a
# thin shell: pull it, pin the runtime knobs, run it.
#
# Upstream image facts (aimodcc/agent2api):
#   ENTRYPOINT /usr/local/bin/agent2api-server
#   EXPOSE     3065, AGENT2API_PROXY_HOME=/data (declared VOLUME), UI at /app/ui
#
# Keep this tag >= the version actually running. The in-place updater below
# migrates the SQLite schema forward and the old binary refuses to open a newer
# schema ("库 schema 版本（43）高于当前程序（38）"), so a redeploy pinned to an
# older tag crash-loops and orkestr keeps the previous container live.
FROM aimodcc/agent2api:3.6.2-beta.3

# orkestr injects PORT and routes to the port the image EXPOSEs. The server reads
# AGENT2API_PROXY_PORT first, so mirror PORT onto it. The CMD form is required:
# ENV cannot expand another var at build time.
#
# AGENT2API_SELF_UPDATE=1 turns on the panel's in-place updater: it downloads the
# signed release tarball, verifies its .sha256, swaps /usr/local/bin/agent2api-server
# and /app/ui inside this container's writable layer, then exits — the platform
# restarts the same container and the new version boots. Verified on orkestr: a
# process exit is followed by an automatic restart of the *same* container
# (name keeps the deployment id), so the swapped files survive. A redeploy
# rebuilds from the pinned tag and drops back to the image version.
#
# AGENT2API_DEPLOY=docker pins container detection (the updater refuses to run
# when it thinks it is an unmanaged foreground process).
ENV AGENT2API_HOST=0.0.0.0 \
    AGENT2API_PROXY_HOME=/data \
    AGENT2API_UI_DIR=/app/ui \
    AGENT2API_SELF_UPDATE=1 \
    AGENT2API_DEPLOY=docker \
    AGENT2API_CAPTCHA_ENABLED=0 \
    AGENT2API_PROXY_PORT=3065

# Data lives in the image's declared /data volume so a redeploy keeps the SQLite
# db (providers, keys, panel admin) instead of reseeding from env on every boot.
VOLUME ["/data"]

EXPOSE 3065

# orkestr hands the app a PORT and health-checks that port. The server only
# honours AGENT2API_PROXY_PORT, so bridge the two: a platform-provided PORT wins,
# otherwise fall back to the baked 3065 that the image EXPOSEs.
ENTRYPOINT ["/bin/sh", "-c", "if [ -n \"$PORT\" ]; then export AGENT2API_PROXY_PORT=\"$PORT\"; fi; exec /usr/local/bin/agent2api-server"]
