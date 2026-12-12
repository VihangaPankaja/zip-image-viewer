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

[![ZIP Image Viewer in the Tide theme, with Cosmic Cliffs open beside the archive tree and a strip of nearby images.](docs/images/archive-explorer.webp)](docs/images/archive-explorer.webp)

## Explore the workspace

| Feature                                                                                                                                                                                               | Preview                                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **[Manage downloads](docs/guides/downloads.md)**<br>Paste links, add a magnet, or drop files from your device. Filter the queue to find transfers that need attention.                                | [<img src="docs/images/downloads.webp" width="420" alt="Download queue with transfer progress, speed, remaining time and pause controls" />](docs/images/downloads.webp)   |
| **[Choose files](docs/guides/archives.md)**<br>Inspect ZIP contents before extracting, open nested archives, or export selected files together. For torrents, choose files and adjust their priority. | [<img src="docs/images/selection.webp" width="280" alt="File tree in selection mode with two images selected for download" />](docs/images/selection.webp)                 |
| **[Browse images](docs/guides/playback.md)**<br>Jump between thumbnails, zoom in for detail, or open the slideshow to read a comic. Preview PDFs, text, code and audio in the same workspace.         | [<img src="docs/images/mobile-reader.webp" width="245" alt="Phone preview with zoom controls and a row of image thumbnails" />](docs/images/mobile-reader.webp)            |
| **[Stream video](docs/guides/playback.md)**<br>Play the original or let FFmpeg remux or transcode it for the browser. Seek with thumbnails and choose available audio tracks or captions.             | [<img src="docs/images/mobile-video.webp" width="220" alt="Carina Nebula video paused on a phone with playback and fullscreen controls" />](docs/images/mobile-video.webp) |
| **[Choose a theme](docs/guides/settings.md)**<br>Apply a preset or follow the device theme. Adjust the dark surface, accent and file density independently.                                           | [<img src="docs/images/presets.webp" width="420" alt="Tide, Iris, Ember, Pearl and Onyx color presets" />](docs/images/presets.webp)                                       |

Use **F6** and **Shift+F6** to move between regions. Press **/** to search an
open archive, **A** to add downloads, or **?** to see the shortcuts. The
character shortcuts can be disabled in Settings.

[Persistent storage](docs/guides/storage.md) keeps downloads across restarts
and lets you manage originals, extracted files and cached previews.

<details>
<summary>Screenshot credits</summary>

The screenshots use sample files and simulated transfer progress.
[Cosmic Cliffs](https://esawebb.org/images/weic2205a/),
[Webb’s First Deep Field](https://esawebb.org/images/weic2209a/),
[Stephan’s Quintet](https://esawebb.org/images/weic2208a/) and
[Pan of the Carina Nebula](https://esawebb.org/videos/weic2205b/) are credited
to NASA, ESA, CSA and STScI. The [Pillars of Creation](https://esawebb.org/images/weic2216a/)
also credits J. DePasquale, A. Koekemoer and A. Pagan (STScI).
The [Southern Ring Nebula](https://esawebb.org/images/weic2207a/) also credits
the Webb ERO Production Team. Video music by Mylonite, _Breath of my Soul_.
[CC BY 4.0](https://esawebb.org/copyright/).

</details>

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
