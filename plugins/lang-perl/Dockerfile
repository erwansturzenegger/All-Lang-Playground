ARG VERSION=5.42
FROM perl:${VERSION}-slim
ARG VERSION
LABEL org.opencontainers.image.title="allLang Perl" \
      org.opencontainers.image.description="Perl with cpanm and local::lib" \
      org.opencontainers.image.licenses="Artistic-1.0-Perl OR GPL-1.0-or-later" \
      org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.version="${VERSION}"

RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps gcc make libc6-dev \
    && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL https://cpanmin.us | perl - --notest --no-man-pages App::cpanminus local::lib \
    && rm -rf /root/.cpanm
ENV PERL_CPANM_HOME=/cache/perl/cpanm \
    PERL_LOCAL_LIB_ROOT=/cache/perl \
    PERL5LIB=/cache/perl/lib/perl5 \
    PERL_MM_OPT="INSTALL_BASE=/cache/perl" \
    PERL_MB_OPT="--install_base /cache/perl" \
    PATH=/cache/perl/bin:$PATH
# keep local::lib bin on PATH in login shells (bash -l resets PATH from /etc/profile)
RUN echo 'export PATH="/cache/perl/bin:$PATH"' > /etc/profile.d/perl-local-lib.sh
WORKDIR /workspace
