ARG VERSION=10
FROM mcr.microsoft.com/dotnet/sdk:${VERSION}.0
ARG VERSION
LABEL org.opencontainers.image.title="allLang VB.NET" \
      org.opencontainers.image.description="Visual Basic on the .NET SDK" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.version="${VERSION}"

RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps \
    && rm -rf /var/lib/apt/lists/*
ENV DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1 \
    NUGET_PACKAGES=/cache/nuget
COPY vbrun /usr/local/bin/vbrun
WORKDIR /workspace
