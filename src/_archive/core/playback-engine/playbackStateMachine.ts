import type { PlaybackState } from '../contracts';

export type PlaybackStateEvent =
  | 'prime'
  | 'start'
  | 'seek'
  | 'loop_on'
  | 'loop_off'
  | 'stop'
  | 'recover'
  | 'reset';

const transitions: Record<PlaybackState, Partial<Record<PlaybackStateEvent, PlaybackState>>> = {
  idle: {
    prime: 'primed'
  },
  primed: {
    start: 'playing',
    stop: 'idle',
    reset: 'idle'
  },
  playing: {
    seek: 'seeking',
    loop_on: 'looping',
    stop: 'stopping',
    recover: 'recovering'
  },
  seeking: {
    start: 'playing',
    stop: 'stopping',
    recover: 'recovering'
  },
  looping: {
    loop_off: 'playing',
    seek: 'seeking',
    stop: 'stopping',
    recover: 'recovering'
  },
  stopping: {
    reset: 'idle'
  },
  recovering: {
    start: 'playing',
    stop: 'stopping',
    reset: 'idle'
  }
};

export class PlaybackKernelStateMachine {
  private state: PlaybackState = 'idle';

  current(): PlaybackState {
    return this.state;
  }

  dispatch(event: PlaybackStateEvent): PlaybackState {
    const next = transitions[this.state][event];
    if (!next) {
      return this.state;
    }
    this.state = next;
    return this.state;
  }
}
