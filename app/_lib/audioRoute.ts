/**
 * iOS audio-session choices for Ask.
 *
 * expo-av maps allowsRecordingIOS to AVAudioSessionCategoryPlayAndRecord and
 * does not set AVAudioSessionCategoryOptionDefaultToSpeaker, so playback stays
 * on the receiver (earpiece) until recording is turned off. Playback uses
 * AVAudioSessionCategoryPlayback when playsInSilentModeIOS is true, which uses
 * the loudspeaker (or headphones, when those are connected) and stays audible
 * with the silent switch on. DoNotMix keeps that playback from being ducked.
 * InterruptionModeIOS.DoNotMix is 1. InterruptionModeAndroid.DuckOthers is 2.
 * Apply playback only after the recorder has stopped. Apply recording only
 * while the microphone is open.
 */
export type AskAudioRoute = {
  allowsRecordingIOS: boolean;
  playsInSilentModeIOS: boolean;
  staysActiveInBackground: boolean;
  interruptionModeIOS: number;
  shouldDuckAndroid: boolean;
  interruptionModeAndroid: number;
  playThroughEarpieceAndroid: boolean;
};

export function playbackAudioMode(): AskAudioRoute {
  return {
    allowsRecordingIOS: false,
    playsInSilentModeIOS: true,
    staysActiveInBackground: false,
    interruptionModeIOS: 1,
    shouldDuckAndroid: true,
    interruptionModeAndroid: 2,
    playThroughEarpieceAndroid: false,
  };
}

export function recordingAudioMode(): AskAudioRoute {
  return {
    ...playbackAudioMode(),
    allowsRecordingIOS: true,
  };
}
