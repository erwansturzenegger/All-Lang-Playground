FROM debian:trixie-slim
ARG VERSION=25
LABEL org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.title="alllang-java" \
      org.opencontainers.image.licenses="GPL-2.0-only WITH Classpath-exception-2.0 AND Apache-2.0 AND MIT"
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps unzip \
    && rm -rf /var/lib/apt/lists/*

# Temurin JDK (Adoptium API, multi-arch). VERSION = feature release (latest GA build of the line)
RUN set -eux; a=$(dpkg --print-architecture); case $a in amd64) a=x64;; arm64) a=aarch64;; esac; \
    mkdir -p /opt/java && curl -fsSL "https://api.adoptium.net/v3/binary/latest/${VERSION}/ga/linux/$a/jdk/hotspot/normal/eclipse" \
      | tar xz -C /opt/java --strip-components=1 \
    && rm -rf /opt/java/lib/src.zip /opt/java/man
ENV JAVA_HOME=/opt/java

# Maven (local repo -> /cache/m2 via settings.xml)
ARG MAVEN_VERSION=3.9.16
RUN mkdir -p /opt/maven && curl -fsSL "https://archive.apache.org/dist/maven/maven-3/${MAVEN_VERSION}/binaries/apache-maven-${MAVEN_VERSION}-bin.tar.gz" \
      | tar xz -C /opt/maven --strip-components=1 \
    && printf '%s\n' '<settings><localRepository>/cache/m2</localRepository></settings>' > /opt/maven/conf/settings.xml

# JBang (//DEPS, .java/.kt/.jsh)
ARG JBANG_VERSION=0.144.0
RUN curl -fsSL "https://github.com/jbangdev/jbang/releases/download/v${JBANG_VERSION}/jbang-${JBANG_VERSION}.tar" | tar x -C /opt \
    && mv /opt/jbang-${JBANG_VERSION} /opt/jbang

ENV JBANG_DIR=/cache/jbang JBANG_REPO=/cache/m2 JBANG_NO_VERSION_CHECK=true \
    PATH=/opt/jbang/bin:/opt/maven/bin:/opt/java/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

# jrun: jbang with neighbouring lib/*.jar on the classpath
RUN printf '%s\n' '#!/bin/bash' \
  'R=(); for o in ${PG_JVM_OPTS:--XX:+UseSerialGC -XX:TieredStopAtLevel=1 -XX:MaxRAMPercentage=75 -Xshare:auto}; do R+=("-R=$o"); done' \
  'if [ -d lib ]; then exec jbang "${R[@]}" --cp "lib/*" "$@"; else exec jbang "${R[@]}" "$@"; fi' > /usr/local/bin/jrun \
  && chmod +x /usr/local/bin/jrun
WORKDIR /workspace
