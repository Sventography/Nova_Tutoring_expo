/**
 * iOS audio-session choices for Ask.
 *
 * expo-av maps allowsRecordingIOS to AVAudioSessionCategoryPlayAndRecord, which
 * plays through the receiver (earpiece) unless recording is turned off.
 * Playback uses AVAudioSessionCategoryPlayback when playsInSilentModeIOS is
 * true, so speech uses the loudspeaker and is audible with the silent switch on.
 * InterruptionModeIOS.DoNotMix is 1. InterruptionModeAndroid.DuckOthers is 2.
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
