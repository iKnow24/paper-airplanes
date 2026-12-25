// When things happen in the film, in seconds. The picture and the sound both read this.
export const L = [
  -0.62, 0.8, 1.6, 2.25, 2.8, 3.25, 3.65, 4.05, 4.4, 4.75, 5.1, 5.45, 5.8, 6.15, 6.5, 6.85, 7.2, 7.55, 7.9,
  8.25,
]; // each round is thrown; the first is already in the air at 0
export const CUT = [0, 5.3, 10.6],
  SLOW = 0.62;
export const beats = (time) => {
  const THROW = CUT[2] + 0.2,
    DOWN = THROW + time / SLOW,
    OPEN = DOWN + 1.45;
  return {
    THROW,
    DOWN,
    OPEN,
    WING: OPEN + 0.25,
    FOLDS: OPEN + 0.75,
    EACH: 0.3,
    WORDS: OPEN + 1.0,
    END: OPEN + 3.1,
  };
};
