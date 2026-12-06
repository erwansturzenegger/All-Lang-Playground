ARG VERSION=10
FROM mcr.microsoft.com/dotnet/sdk:${VERSION}.0
LABEL org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.title="alllang-dotnet" \
      org.opencontainers.image.licenses="MIT"
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps \
    && rm -rf /var/lib/apt/lists/*
ENV NUGET_PACKAGES=/cache/nuget \
    DOTNET_CLI_HOME=/cache/dotnet \
    DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1 \
    DOTNET_gcServer=0 DOTNET_GCHeapHardLimit=0x30000000 DOTNET_TieredPGO=0 \
    MSBUILDDISABLENODEREUSE=1 DOTNET_USE_POLLING_FILE_WATCHER=1
# csrun: runs a standalone .cs file by generating a temporary project (cached in /tmp/csrun/<name>); target framework follows the SDK
RUN printf '%s\n' '#!/bin/bash' \
 'set -e; f="$1"; n=$(basename "$f" .cs); d=/tmp/csrun/$n; tfm=net$(dotnet --version | cut -d. -f1).0' \
 'mkdir -p "$d"; cp "$f" "$d/Program.cs"' \
 '[ -f "$d/$n.csproj" ] || printf "<Project Sdk=\"Microsoft.NET.Sdk\"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>$tfm</TargetFramework><ImplicitUsings>enable</ImplicitUsings><Nullable>enable</Nullable><InvariantGlobalization>true</InvariantGlobalization></PropertyGroup></Project>" > "$d/$n.csproj"' \
 'cd "$d" && dotnet build -nologo -v q -o out >/dev/null || { dotnet build -nologo -v q -o out; exit 1; }' \
 'cd - >/dev/null; exec dotnet "$d/out/$n.dll"' > /usr/local/bin/csrun && chmod +x /usr/local/bin/csrun
WORKDIR /workspace
