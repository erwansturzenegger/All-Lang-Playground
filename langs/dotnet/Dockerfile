FROM mcr.microsoft.com/dotnet/sdk:8.0-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps \
    && rm -rf /var/lib/apt/lists/*
ENV NUGET_PACKAGES=/cache/nuget \
    DOTNET_CLI_HOME=/cache/dotnet \
    DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1 \
    DOTNET_gcServer=0 DOTNET_GCHeapHardLimit=0x30000000 DOTNET_TieredPGO=0 \
    MSBUILDDISABLENODEREUSE=1 DOTNET_USE_POLLING_FILE_WATCHER=1
# csrun: runs a standalone .cs file by generating a temporary project (cached in /tmp/csrun/<name>)
RUN printf '%s\n' '#!/bin/bash' \
 'set -e; f="$1"; n=$(basename "$f" .cs); d=/tmp/csrun/$n' \
 'mkdir -p "$d"; cp "$f" "$d/Program.cs"' \
 '[ -f "$d/$n.csproj" ] || printf "<Project Sdk=\"Microsoft.NET.Sdk\"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net8.0</TargetFramework><ImplicitUsings>enable</ImplicitUsings><Nullable>enable</Nullable><InvariantGlobalization>true</InvariantGlobalization></PropertyGroup></Project>" > "$d/$n.csproj"' \
 'cd "$d" && dotnet build -nologo -v q -o out >/dev/null || { dotnet build -nologo -v q -o out; exit 1; }' \
 'cd - >/dev/null; exec dotnet "$d/out/$n.dll"' > /usr/local/bin/csrun && chmod +x /usr/local/bin/csrun
WORKDIR /workspace
