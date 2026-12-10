# ZIP Image Viewer

**Open archives and play media from your own server, right in your browser.**

[![Quality](https://github.com/VihangaPankaja/zip-image-viewer/actions/workflows/quality.yml/badge.svg?branch=master)](https://github.com/VihangaPankaja/zip-image-viewer/actions/workflows/quality.yml)
[![Media benchmarks](https://github.com/VihangaPankaja/zip-image-viewer/actions/workflows/media-benchmarks.yml/badge.svg?branch=master)](https://github.com/VihangaPankaja/zip-image-viewer/actions/workflows/media-benchmarks.yml)
[![Docker Hub](https://img.shields.io/docker/pulls/vihangapankaja/zip-image-viewer?label=Docker%20Hub&logo=docker)](https://hub.docker.com/r/vihangapankaja/zip-image-viewer)

[Run in Docker](#run-in-docker) · [User guide](docs/README.md#using-the-app) · [Issues](https://github.com/VihangaPankaja/zip-image-viewer/issues)

Run ZIP Image Viewer on a home server or VPS. Give it a public download link, a
magnet link, or a public `.torrent` URL, then browse and preview the files on a phone or
computer. Your server handles the transfer, extraction and video processing.
Your device receives the preview or stream instead of saving the entire download
first. You can still save originals when you want them.

![The desktop Explorer opens a photo from an extracted ZIP, with sessions, file search, and archive contents on the left.](docs/images/archive-explorer.webp)

_Desktop Explorer with [Cosmic Cliffs](https://esawebb.org/images/weic2205a/).
Image credit: NASA, ESA, CSA, and STScI ([CC BY 4.0](https://esawebb.org/copyright/))._

## What you can do

| Feature                          | How it works                                                                                                                                                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Browse archives**              | See what’s inside a ZIP after it finishes downloading on the server, then extract just the files you select. Open supported nested or password-protected archives.                                                              |
| **Play video in the browser**    | Play compatible files directly. For other supported media, the server can remux or transcode on the fly with FFmpeg and stream adaptive HLS. Find a scene with thumbnail seeking and choose available audio tracks or captions. |
| **Choose torrent files**         | Select and prioritize individual files. Some compatible torrent videos can play while they’re still downloading if the necessary pieces are available; other formats need to finish first.                                      |
| **Preview more than images**     | Read PDFs, text, and code; browse images and comic pages; or listen to audio without leaving the workspace.                                                                                                                     |
| **Keep a library on the server** | Use persistent storage to keep downloads across restarts and manage original files and derived previews.                                                                                                                        |

### Watch on a phone

<img src="docs/images/mobile-video.webp" width="390" alt="Mobile Preview playing the Carina Nebula video, with play, seek, volume and fullscreen controls." />

_Mobile Preview with the actual 480p transcode of [Pan of the Carina Nebula](https://esawebb.org/videos/weic2205b/).
Video credit: NASA, ESA, CSA, and STScI. Music in the original video: Mylonite, Breath of my Soul ([CC BY 4.0](https://esawebb.org/copyright/))._

## Run in Docker

Start the [published image](https://hub.docker.com/r/vihangapankaja/zip-image-viewer)
on a Linux x86-64 host with a persistent volume:

```sh
docker run -d --name zip-image-viewer \
  -p 127.0.0.1:8080:8080 \
  -v zip-image-viewer-data:/app/sessions \
  vihangapankaja/zip-image-viewer:latest
```

Open <http://localhost:8080> on the host. The loopback binding keeps it off the
network by default. For access from another device, put it behind an authenticated
HTTPS reverse proxy, or bind it to a private interface restricted to trusted
clients. **The app has no built-in authentication.** Don’t expose it directly to
the internet. See the [deployment guide](docs/reference/deployment.md) for
remote access, storage and pinning images by digest.

To build your own image instead, clone this repository and run
`docker build -t zip-image-viewer .`, then use `zip-image-viewer` as the image in the
command above.

## Get started

To run the development app, install [Vite+](https://viteplus.dev/guide/), clone
this repository, and run:

```sh
vp install --frozen-lockfile
vpr dev
```

Open <http://localhost:5173>. The API runs on <http://localhost:8080>. The
repository selects Node and the package manager. FFmpeg and 7-Zip are included in
the project dependencies.

## Documentation

- [Downloads and archives](docs/guides/downloads.md)
- [Archive formats and local imports](docs/guides/archives.md)
- [Media playback](docs/guides/playback.md)
- [Storage and retention](docs/guides/storage.md)
- [Development](docs/development/README.md)
- [Deployment](docs/reference/deployment.md) · [Configuration](docs/reference/configuration.md) · [API](docs/reference/api.md)
