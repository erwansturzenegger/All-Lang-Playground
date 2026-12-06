ARG VERSION=2
FROM debian:bookworm-slim AS base
RUN echo base
FROM base AS tools
ARG VERSION
RUN echo ${VERSION}
FROM alpine:3.${VERSION}
COPY --from=tools /etc/hostname /x
