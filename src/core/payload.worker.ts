import {
  payloadCases,
  payloadRow,
  overlayJob,
  refinePayload,
  type PayloadJob,
  type PayloadRow,
} from "./payload";
self.onmessage = ({ data }: MessageEvent<PayloadJob>) => {
  try {
    const cases = payloadCases(data);
    const variation = overlayJob(data);
    const rows: PayloadRow[] = [];
    function send(row: PayloadRow, load: (typeof cases)[number]) {
      if (variation) row.comparison = payloadRow(variation, load).max?.distance;
      rows.push(row);
      self.postMessage({ row, total: cases.length });
    }
    for (const c of cases) send(payloadRow(data, c), c);
    const extra = refinePayload(data, rows);
    if (extra?.minimum)
      send(extra, {
        current: false,
        stationMasses: extra.minimum.stationMasses,
      });
    self.postMessage({ done: true, total: rows.length });
  } catch (e) {
    self.postMessage({ error: (e as Error).message, total: 0, done: true });
  }
};
