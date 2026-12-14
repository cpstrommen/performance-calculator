// Display labels only; preserve the original provenance in the downloadable register.
export const uiText = (text: string) =>
  text
    .replace(/\bhypothetical\b/gi, "alternative")
    .replace(/\bestimated?\b/gi, "calculated")
    .replace(/\bestimates\b/gi, "calculations")
    .replace(/\bestimation\b/gi, "calculation");
