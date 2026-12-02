// Keep the film, dialogue and sound effects at their original timing.
export const FILM_PLAYBACK_RATE = 1;
export const TICKET_REFRESH_RATE = 2;

// Seconds from the start of the incoming call to each ring and the director’s pickup cue.
export const incomingCall = Object.freeze({
  firstRingAt: .72,
  ringPeriod: 3.65,
  answerAt: 6.8,
});

// Seconds on the same rooftop clock used by the director, the projector and rehearsal.
export const rooftop = Object.freeze({
  firstLineAt: 6.66,
  replyAt: 9.28,
  pushFrom: 11.8,
  framedAt: 17.1,
  numbersAt: 17.20,
  rollingAt: 17.75,
});
