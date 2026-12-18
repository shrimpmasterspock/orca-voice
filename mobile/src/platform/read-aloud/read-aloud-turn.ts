import { useEffect, useSyncExternalStore } from 'react'
import { AppState, type NativeEventSubscription } from 'react-native'
import type { ReadAloudEngine } from './read-aloud-contract'

// One reply speaks at a time across the chat; rows come and go as the list scrolls, so the turn lives here.
type Turn = { id: string; engine: ReadAloudEngine }

/** 'stopped' by its own button or by leaving, 'replaced' by another reply, 'failed' with nothing heard. */
export type ReadAloudEnd = 'ended' | 'stopped' | 'replaced' | 'failed'

let current: Turn | null = null
let leaving: NativeEventSubscription | null = null
const listeners = new Set<() => void>()

function setTurn(turn: Turn | null): void {
  current = turn
  // Watched only while a voice plays: leaving the app stops it.
  if (turn && !leaving) {
    leaving = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        stopReadAloud()
      }
    })
  } else if (!turn && leaving) {
    leaving.remove()
    leaving = null
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function stopReadAloud(): void {
  const turn = current
  if (turn) {
    setTurn(null)
    turn.engine.stop()
  }
}

export function toggleReadAloud(engine: ReadAloudEngine, id: string, text: string): void {
  if (current?.id === id) {
    stopReadAloud()
    return
  }
  void readAloud(engine, id, text)
}

/** Reads a reply aloud in place of whatever is playing. */
export async function readAloud(
  engine: ReadAloudEngine,
  id: string,
  text: string
): Promise<ReadAloudEnd> {
  stopReadAloud()
  const turn = { id, engine }
  setTurn(turn)
  const heard = await engine.speak(text).catch(() => false)
  if (current !== turn) {
    return current ? 'replaced' : 'stopped'
  }
  setTurn(null)
  return heard ? 'ended' : 'failed'
}

/** Runs `listener` whenever a reply starts being read. */
export function onReadAloudStart(listener: () => void): () => void {
  return subscribe(() => {
    if (current) {
      listener()
    }
  })
}

export function useReadAloudSpeaking(id: string): boolean {
  return useSyncExternalStore(subscribe, () => current?.id === id)
}

/** Stops the voice when the chat changes or closes. */
export function useStopReadAloudWithChat(scopeKey: string): void {
  useEffect(() => stopReadAloud, [scopeKey])
}
