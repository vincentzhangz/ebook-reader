# Contributing

Thanks for your interest in contributing to **Ebook Reader**! This document explains how to get set up and what we expect from contributions.

## Code of Conduct

This project adheres to the [Contributor Covenant Code of Conduct](./CODE_OF_CONDUCT.md). By participating, you are expected to uphold it.

## Getting started

### Prerequisites

- [Bun](https://bun.sh)
- [Rust](https://rustup.rs)
- Tauri v2 system dependencies: https://v2.tauri.app/start/prerequisites/
- **iOS**: Xcode + CocoaPods
- **Android**: Android Studio / SDK (`ANDROID_HOME`)

### Install & run

```bash
bun install
bun tauri dev        # desktop
bun tauri ios dev    # iOS simulator (run `bun tauri ios init` first)
bun tauri android dev # Android emulator (run `bun tauri android init` first)
```

## Project layout

- `src/` — React + TypeScript frontend (TanStack Router, shadcn/ui on Base UI, Motion).
- `src-tauri/` — Rust/Tauri backend. `src-tauri/gen/` is generated and gitignored.
- `src/lib/` — EPUB/PDF parsing, library index, covers, metadata.

## Making changes

1. Fork the repo and create a feature branch (`feat/...`, `fix/...`, `chore/...`).
2. Keep changes focused and small where possible.
3. Run a build before submitting: `bun run build`.
4. Commit using clear, imperative messages (e.g. `fix: handle empty EPUB metadata`).

## License

By contributing, you agree that your contributions will be licensed under the
[Apache License 2.0](./LICENSE).
