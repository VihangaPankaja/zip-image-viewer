import { useEffect, useRef, useState } from "react";
import { buildAudioQueue, shuffleAudioQueue, type AudioTrack } from "./audioQueue";
import { useAudioElement } from "./useAudioElement";
import type { PreviewNode } from "../workspace/types";

export type AudioWorkspace = {
  sessionId: string;
  files: readonly PreviewNode[];
  selectedPath: string;
  onSelect: (path: string) => void;
};

type AudioQueues = {
  ordered: AudioTrack[];
  shuffled: AudioTrack[] | null;
};

function newAudioQueues(tracks: AudioTrack[], selectedPath: string, shuffle: boolean): AudioQueues {
  return {
    ordered: tracks,
    shuffled: shuffle ? shuffleAudioQueue(tracks, selectedPath) : null,
  };
}

function addTrack(queues: AudioQueues, track: AudioTrack): AudioQueues {
  if (queues.ordered.some(({ path }) => path === track.path)) return queues;
  return {
    ordered: [...queues.ordered, track],
    shuffled: queues.shuffled ? [...queues.shuffled, track] : null,
  };
}

function useAudioSelection(
  workspace: AudioWorkspace,
  element: ReturnType<typeof useAudioElement>,
  setQueues: React.Dispatch<React.SetStateAction<AudioQueues>>,
  shuffle: boolean,
) {
  const ownedSession = useRef("");
  const lastSelection = useRef("");
  const { sessionId, files, selectedPath } = workspace;
  const { audioRef, load, track } = element;
  useEffect(() => {
    const changedSession = ownedSession.current !== sessionId;
    if (changedSession) {
      ownedSession.current = sessionId;
      setQueues(newAudioQueues([], "", shuffle));
      load(null, false);
    }
    if (!sessionId) return;
    const selection = JSON.stringify([sessionId, selectedPath]);
    if (!changedSession && lastSelection.current === selection) return;
    lastSelection.current = selection;
    const tracks = buildAudioQueue(sessionId, files);
    const selected = tracks.find(({ path }) => path === selectedPath);
    if (!selected || (!changedSession && selected.url === track?.url)) return;
    const fresh = newAudioQueues(tracks, selected.path, shuffle);
    setQueues((current) =>
      changedSession || !current.ordered.length ? fresh : addTrack(current, selected),
    );
    load(selected, !changedSession && audioRef.current?.paused === false);
  }, [sessionId, files, selectedPath, load, shuffle, track?.url, audioRef, setQueues]);
  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      audio?.pause();
      audio?.removeAttribute("src");
      audio?.load();
    };
  }, [audioRef]);
  return () => {
    const tracks = buildAudioQueue(sessionId, files);
    const first = tracks.find((item) => item.path === selectedPath) ?? tracks.at(0);
    setQueues(newAudioQueues(tracks, first?.path ?? "", shuffle));
    if (first) {
      load(first, false);
      workspace.onSelect(first.path);
    }
  };
}

function usePlaybackQueue(workspace: AudioWorkspace, element: ReturnType<typeof useAudioElement>) {
  const [queues, setQueues] = useState<AudioQueues>({ ordered: [], shuffled: null });
  const { ordered, shuffled } = queues;
  const queue = shuffled ?? ordered;
  const shuffle = shuffled !== null;
  const restoreQueue = useAudioSelection(workspace, element, setQueues, shuffle);

  return {
    queue,
    shuffle,
    restoreQueue,
    removeTrack: (path: string) => {
      const without = (items: AudioTrack[]) => items.filter((track) => track.path !== path);
      setQueues((previous) => ({
        ordered: without(previous.ordered),
        shuffled: previous.shuffled ? without(previous.shuffled) : null,
      }));
    },
    toggleShuffle: () => {
      const next = shuffle ? null : shuffleAudioQueue(ordered, element.track?.path ?? "");
      setQueues({ ordered, shuffled: next });
    },
    reorder: (path: string, direction: number) => {
      const next = [...queue];
      const position = next.findIndex((item) => item.path === path);
      const target = position + direction;
      if (position < 0 || target < 0 || target >= next.length) return;
      [next[position], next[target]] = [next[target], next[position]];
      setQueues(shuffle ? { ordered, shuffled: next } : { ordered: next, shuffled: null });
    },
  };
}

export function useAudioPlayback(workspace: AudioWorkspace) {
  const element = useAudioElement();
  const { queue, shuffle, restoreQueue, removeTrack, toggleShuffle, reorder } = usePlaybackQueue(
    workspace,
    element,
  );
  const [repeat, setRepeat] = useState("off");
  const choose = (next: AudioTrack, keepPlaying?: boolean) => {
    element.load(next, keepPlaying ?? element.audioRef.current?.paused === false);
    if (workspace.selectedPath === element.track?.path) workspace.onSelect(next.path);
  };
  const index = queue.findIndex(({ path }) => path === element.track?.path);
  const neighbor = (direction: number): AudioTrack | undefined => {
    if (!queue.length || index < 0) return undefined;
    return repeat === "all"
      ? queue[(index + direction + queue.length) % queue.length]
      : queue[index + direction];
  };
  const move = (direction: number, keepPlaying?: boolean) => {
    const next = neighbor(direction);
    if (next) choose(next, keepPlaying);
  };
  const ended = () => {
    if (repeat === "one") {
      element.seek(0);
      element.play();
    } else move(1, true);
    element.sync();
  };
  const remove = (path: string) => {
    const next = queue.filter((item) => item.path !== path);
    if (element.track?.path === path) {
      const replacement: AudioTrack | undefined = next.at(Math.min(index, next.length - 1));
      element.load(replacement ?? null, element.audioRef.current?.paused === false);
      if (replacement) workspace.onSelect(replacement.path);
    }
    removeTrack(path);
  };
  return {
    ...element,
    restoreQueue,
    queue,
    repeat,
    setRepeat,
    shuffle,
    toggleShuffle,
    choose,
    move,
    remove,
    reorder,
    ended,
    canPrevious: Boolean(neighbor(-1)),
    canNext: Boolean(neighbor(1)),
    retry: () => element.load(element.track, false),
  };
}
export type AudioPlayback = ReturnType<typeof useAudioPlayback>;
