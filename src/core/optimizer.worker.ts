import { optimizeRow, type Search } from "./optimization";

self.onmessage = ({ data }: MessageEvent<Search>) => {
  try {
    for (const altitude of data.levels)
      self.postMessage({ row: optimizeRow(data, altitude) });
  } catch (error) {
    self.postMessage({ error: (error as Error).message });
  }
};
