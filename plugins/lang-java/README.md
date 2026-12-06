# Java plugin (`lang-java`)

Temurin JDK with JBang (//DEPS) and Maven.

- Image: `alllang-java:<version>`, one image per release line: `25`, `21`, `17`, `11` (default `25`).
- Default image size: 508 MB (uncompressed, 25).
- Memory limit: 1024 MB by default (adjustable per version in the UI).
- Caches live under `/cache` (shared volume), the working directory is `/workspace`.
- TIOBE rank (December 2026): 3.

## Tools and licenses

- OpenJDK (Eclipse Temurin) - GPL-2.0-only WITH Classpath-exception-2.0
- Apache Maven - Apache-2.0
- JBang - MIT

The plugin files themselves are MIT licensed. The tools are separate, unmodified programs inside the image.

## Notes

The JDK is the latest GA build of the selected feature release from the Adoptium API. `jrun file.java` runs a single file through JBang (`//DEPS` supported, `lib/*.jar` added to the classpath). Maven caches to `/cache/m2`, JBang to `/cache/jbang`. Tool versions: Maven 3.9.16, JBang 0.144.0.

## Build and test locally

```sh
make plugin P=java V=25        # builds alllang-java:25
make plugin-test P=java V=25   # builds, runs `jrun test/hello.java` and compares with test/expected.txt
```
